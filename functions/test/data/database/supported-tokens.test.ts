// functions/test/data/database/supported-tokens.test.ts
import { describe, it, expect, vi, beforeEach } from "vitest";

const mocks = vi.hoisted(() => {
  const get = vi.fn();
  const collection = vi.fn();
  const db = { collection };
  const getFirestore = vi.fn();
  return { get, collection, db, getFirestore };
});

vi.mock("firebase-admin/firestore", () => ({
  getFirestore: mocks.getFirestore,
}));

type TokensModule = typeof import("../../../src/data/database/supported-tokens");
let tokens: TokensModule;

const doc = (id: string, data: Record<string, unknown>) => ({ id, data: () => data });
const snapshotOf = (...docs: ReturnType<typeof doc>[]) => ({ docs });

beforeEach(async () => {
  vi.resetModules(); // the module caches `db` at module level

  mocks.get.mockReset();
  mocks.collection.mockReset();
  mocks.getFirestore.mockReset();
  mocks.collection.mockReturnValue({ get: mocks.get });
  mocks.getFirestore.mockReturnValue(mocks.db);
  mocks.get.mockResolvedValue(snapshotOf());

  tokens = await import("../../../src/data/database/supported-tokens");
});

describe("getSupportedTokens", () => {
  it("reads the couponTokens collection", async () => {
    await tokens.getSupportedTokens();

    expect(mocks.collection).toHaveBeenCalledWith("couponTokens");
    expect(mocks.get).toHaveBeenCalledTimes(1);
  });

  it("maps each document id to the token address and keeps its percentage", async () => {
    mocks.get.mockResolvedValue(
      snapshotOf(doc("0xusdt", { percentage: 5 }), doc("0xusdc", { percentage: 10 }))
    );

    const result = await tokens.getSupportedTokens();

    expect(result).toEqual([
      { address: "0xusdt", percentage: 5 },
      { address: "0xusdc", percentage: 10 },
    ]);
  });

  it("returns an empty list when no tokens are configured", async () => {
    mocks.get.mockResolvedValue(snapshotOf());

    await expect(tokens.getSupportedTokens()).resolves.toEqual([]);
  });

  it("keeps the order Firestore returns", async () => {
    mocks.get.mockResolvedValue(
      snapshotOf(doc("0xc", { percentage: 1 }), doc("0xa", { percentage: 2 }), doc("0xb", { percentage: 3 }))
    );

    const result = await tokens.getSupportedTokens();

    expect(result.map((t) => t.address)).toEqual(["0xc", "0xa", "0xb"]);
  });

  it("ignores other fields on the document", async () => {
    mocks.get.mockResolvedValue(
      snapshotOf(doc("0xusdt", { percentage: 5, symbol: "USDT", note: "internal" }))
    );

    const [token] = await tokens.getSupportedTokens();

    expect(token).toEqual({ address: "0xusdt", percentage: 5 });
  });

  describe("current behavior worth knowing about", () => {
    it("does not normalize the address casing", async () => {
      mocks.get.mockResolvedValue(snapshotOf(doc("0xAbCdEf", { percentage: 5 })));

      const [token] = await tokens.getSupportedTokens();

      expect(token.address).toBe("0xAbCdEf");
    });

    it("passes through a missing percentage as undefined", async () => {
      mocks.get.mockResolvedValue(snapshotOf(doc("0xusdt", {})));

      const [token] = await tokens.getSupportedTokens();

      expect(token.percentage).toBeUndefined();
    });

    it.each([0, -5, 100, 500, "5", null])(
      "passes through unvalidated percentage %j",
      async (percentage) => {
        mocks.get.mockResolvedValue(snapshotOf(doc("0xusdt", { percentage })));

        const [token] = await tokens.getSupportedTokens();

        expect(token.percentage).toBe(percentage);
      }
    );

    it("queries Firestore on every call (no caching)", async () => {
      await tokens.getSupportedTokens();
      await tokens.getSupportedTokens();
      await tokens.getSupportedTokens();

      expect(mocks.get).toHaveBeenCalledTimes(3);
    });
  });

  describe("lazy Firestore initialisation", () => {
    it("does not call getFirestore on import", () => {
      expect(mocks.getFirestore).not.toHaveBeenCalled();
    });

    it("calls getFirestore once and reuses the instance", async () => {
      await tokens.getSupportedTokens();
      await tokens.getSupportedTokens();

      expect(mocks.getFirestore).toHaveBeenCalledTimes(1);
    });
  });

  it("propagates Firestore errors", async () => {
    const error = new Error("unavailable");
    mocks.get.mockRejectedValue(error);

    await expect(tokens.getSupportedTokens()).rejects.toBe(error);
  });
});