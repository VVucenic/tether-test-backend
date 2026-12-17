// functions/test/data/database/user.test.ts
import { describe, it, expect, vi, beforeEach } from "vitest";

const mocks = vi.hoisted(() => {
  const userRef = { set: vi.fn(), update: vi.fn() };
  const doc = vi.fn();
  const get = vi.fn();
  const limit = vi.fn();
  const where = vi.fn();
  const collection = vi.fn();
  const db = { collection };
  const getFirestore = vi.fn();
  return { userRef, doc, get, limit, where, collection, db, getFirestore };
});

vi.mock("firebase-admin/firestore", () => ({
  getFirestore: mocks.getFirestore,
}));

type UserModule = typeof import("../../../src/data/database/user");
let user: UserModule;

beforeEach(async () => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.resetModules(); // the module caches `db` at module level

  for (const fn of [
    mocks.userRef.set,
    mocks.userRef.update,
    mocks.doc,
    mocks.get,
    mocks.limit,
    mocks.where,
    mocks.collection,
    mocks.getFirestore,
  ]) {
    fn.mockReset();
  }
  mocks.userRef.set.mockResolvedValue(undefined);
  mocks.userRef.update.mockResolvedValue(undefined);
  mocks.doc.mockReturnValue(mocks.userRef);
  mocks.where.mockReturnValue({ limit: mocks.limit });
  mocks.limit.mockReturnValue({ get: mocks.get });
  mocks.get.mockResolvedValue({ empty: true, docs: [] });
  mocks.collection.mockReturnValue({ doc: mocks.doc, where: mocks.where });
  mocks.getFirestore.mockReturnValue(mocks.db);

  user = await import("../../../src/data/database/user");
});

describe("lazy Firestore initialisation", () => {
  it("does not call getFirestore on import", () => {
    expect(mocks.getFirestore).not.toHaveBeenCalled();
  });

  it("calls getFirestore once and reuses the instance across functions", async () => {
    await user.storeUserData("u1", { publicAddresses: [] } as never);
    await user.storeBackupData("u1", { encrypted: "x" } as never);
    await user.findUserByAddress("ethereum", "0xabc");

    expect(mocks.getFirestore).toHaveBeenCalledTimes(1);
  });
});

describe("storeUserData", () => {
  const makeData = () => ({
    name: "Alice",
    publicAddresses: [
      { network: "ethereum", address: "0xabcDEF" },
      { network: "polygon", address: "0x1234ab" },
    ],
  });

  it("writes the data to users/{uid}", async () => {
    await user.storeUserData("user-1", makeData() as never);

    expect(mocks.collection).toHaveBeenCalledWith("users");
    expect(mocks.doc).toHaveBeenCalledWith("user-1");
    expect(mocks.userRef.set).toHaveBeenCalledTimes(1);
  });

  it("uppercases every public address before storing", async () => {
    await user.storeUserData("user-1", makeData() as never);

    expect(mocks.userRef.set).toHaveBeenCalledWith({
      name: "Alice",
      publicAddresses: [
        { network: "ethereum", address: "0XABCDEF" },
        { network: "polygon", address: "0X1234AB" },
      ],
    });
  });

  it("leaves networks and other fields unchanged", async () => {
    await user.storeUserData("user-1", makeData() as never);

    const stored = mocks.userRef.set.mock.calls[0][0];
    expect(stored.name).toBe("Alice");
    expect(stored.publicAddresses.map((a: { network: string }) => a.network)).toEqual([
      "ethereum",
      "polygon",
    ]);
  });

  it("stores data without publicAddresses unchanged", async () => {
    await user.storeUserData("user-1", { name: "Alice" } as never);

    expect(mocks.userRef.set).toHaveBeenCalledWith({ name: "Alice" });
  });

  it("handles an empty address list", async () => {
    await user.storeUserData("user-1", { publicAddresses: [] } as never);

    expect(mocks.userRef.set).toHaveBeenCalledWith({ publicAddresses: [] });
  });

  it("throws and writes nothing when an address entry has no address", async () => {
    const data = { publicAddresses: [{ network: "ethereum" }] };

    await expect(user.storeUserData("user-1", data as never)).rejects.toThrow(TypeError);

    expect(mocks.userRef.set).not.toHaveBeenCalled();
  });

  it("propagates Firestore errors", async () => {
    mocks.userRef.set.mockRejectedValueOnce(new Error("unavailable"));

    await expect(user.storeUserData("user-1", makeData() as never)).rejects.toThrow("unavailable");
  });

  describe("current behavior worth knowing about", () => {
    it("mutates the caller's object in place", async () => {
      const data = makeData();

      await user.storeUserData("user-1", data as never);

      expect(data.publicAddresses[0].address).toBe("0XABCDEF");
    });

    it("replaces the whole document: set() is called without the merge option", async () => {
      await user.storeUserData("user-1", makeData() as never);

      expect(mocks.userRef.set.mock.calls[0]).toHaveLength(1);
    });
  });
});

describe("storeBackupData", () => {
  it("updates users/{uid} with the backup fields", async () => {
    const backup = { encryptedSeed: "abc", version: 1 };

    await user.storeBackupData("user-1", backup as never);

    expect(mocks.collection).toHaveBeenCalledWith("users");
    expect(mocks.doc).toHaveBeenCalledWith("user-1");
    expect(mocks.userRef.update).toHaveBeenCalledTimes(1);
    expect(mocks.userRef.update).toHaveBeenCalledWith(backup);
  });

  it("passes a copy of the data, not the same object", async () => {
    const backup = { encryptedSeed: "abc" };

    await user.storeBackupData("user-1", backup as never);

    expect(mocks.userRef.update.mock.calls[0][0]).not.toBe(backup);
  });

  it("uses update(), not set(), so it never creates a missing user", async () => {
    await user.storeBackupData("user-1", { encryptedSeed: "abc" } as never);

    expect(mocks.userRef.set).not.toHaveBeenCalled();
  });

  it("propagates Firestore errors (e.g. the user document does not exist)", async () => {
    const error = Object.assign(new Error("5 NOT_FOUND"), { code: 5 });
    mocks.userRef.update.mockRejectedValueOnce(error);

    await expect(user.storeBackupData("missing", { encryptedSeed: "abc" } as never)).rejects.toBe(error);
  });

  it("currently writes whatever fields it is given, including ones unrelated to backups", async () => {
    const hostile = { encryptedSeed: "abc", coupons: [], publicAddresses: [{ network: "ethereum", address: "0XVICTIM" }] };

    await user.storeBackupData("user-1", hostile as never);

    expect(mocks.userRef.update).toHaveBeenCalledWith(hostile);
  });
});

describe("findUserByAddress", () => {
  it("queries users whose publicAddresses contain the uppercased network and address", async () => {
    await user.findUserByAddress("ethereum", "0xabcDEF");

    expect(mocks.collection).toHaveBeenCalledWith("users");
    expect(mocks.where).toHaveBeenCalledWith("publicAddresses", "array-contains", {
      network: "ethereum",
      address: "0XABCDEF",
    });
    expect(mocks.limit).toHaveBeenCalledWith(1);
    expect(mocks.get).toHaveBeenCalledTimes(1);
  });

  it("matches addresses stored by storeUserData (same uppercase format)", async () => {
    const data = { publicAddresses: [{ network: "ethereum", address: "0xabc123" }] };
    await user.storeUserData("user-1", data as never);
    const stored = mocks.userRef.set.mock.calls[0][0].publicAddresses[0];

    await user.findUserByAddress("ethereum", "0xabc123");

    expect(mocks.where.mock.calls[0][2]).toEqual(stored);
  });

  it("does not change the network", async () => {
    await user.findUserByAddress("Polygon", "0xabc");

    expect(mocks.where.mock.calls[0][2].network).toBe("Polygon");
  });

  it("returns the first matching user document", async () => {
    const first = { id: "user-1" };
    const second = { id: "user-2" };
    mocks.get.mockResolvedValue({ empty: false, docs: [first, second] });

    const result = await user.findUserByAddress("ethereum", "0xabc");

    expect(result).toBe(first);
  });

  it("returns undefined when no user has the address", async () => {
    mocks.get.mockResolvedValue({ empty: true, docs: [] });

    await expect(user.findUserByAddress("ethereum", "0xabc")).resolves.toBeUndefined();
  });

  it("rejects with a TypeError when the address is undefined", async () => {
    await expect(user.findUserByAddress("ethereum", undefined as never)).rejects.toThrow(TypeError);

    expect(mocks.where).not.toHaveBeenCalled();
  });

  it("propagates Firestore errors", async () => {
    mocks.get.mockRejectedValue(new Error("unavailable"));

    await expect(user.findUserByAddress("ethereum", "0xabc")).rejects.toThrow("unavailable");
  });
});