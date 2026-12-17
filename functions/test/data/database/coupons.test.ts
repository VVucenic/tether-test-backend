// functions/test/data/database/coupon.test.ts
import { describe, it, expect, vi, beforeEach } from "vitest";

const mocks = vi.hoisted(() => {
  const userRef = { update: vi.fn(), get: vi.fn() };
  const doc = vi.fn();
  const collection = vi.fn();
  const tx = { get: vi.fn(), update: vi.fn() };
  const runTransaction = vi.fn();
  const db = { collection, runTransaction };
  const getFirestore = vi.fn();
  const arrayUnion = vi.fn();
  return { userRef, doc, collection, tx, runTransaction, db, getFirestore, arrayUnion };
});

vi.mock("firebase-admin/firestore", () => ({
  getFirestore: mocks.getFirestore,
  FieldValue: { arrayUnion: mocks.arrayUnion },
}));

type CouponModule = typeof import("../../../src/data/database/coupon");
let coupons: CouponModule;

const makeCoupon = (overrides: Record<string, unknown> = {}) => ({
  coupon: "0xcoupon1",
  fullAmount: 5,
  key: "0xprivatekey1",
  contract: "0xcontract",
  txHash: "0xtx1",
  wasUsed: false,
  ...overrides,
});

const snapshotOf = (data: Record<string, unknown> | undefined) => ({ data: () => data });

beforeEach(async () => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.resetModules(); // the module caches `db` at module level

  for (const fn of [
    mocks.userRef.update,
    mocks.userRef.get,
    mocks.doc,
    mocks.collection,
    mocks.tx.get,
    mocks.tx.update,
    mocks.runTransaction,
    mocks.getFirestore,
    mocks.arrayUnion,
  ]) {
    fn.mockReset();
  }
  mocks.doc.mockReturnValue(mocks.userRef);
  mocks.collection.mockReturnValue({ doc: mocks.doc });
  mocks.runTransaction.mockImplementation(async (fn: (tx: unknown) => unknown) => fn(mocks.tx));
  mocks.getFirestore.mockReturnValue(mocks.db);
  mocks.arrayUnion.mockImplementation((...items: unknown[]) => ({ op: "arrayUnion", items }));
  mocks.userRef.update.mockResolvedValue(undefined);

  coupons = await import("../../../src/data/database/coupon");
});

describe("lazy Firestore initialisation", () => {
  it("does not call getFirestore on import", () => {
    expect(mocks.getFirestore).not.toHaveBeenCalled();
  });

  it("calls getFirestore once and reuses the instance across calls", async () => {
    mocks.userRef.get.mockResolvedValue(snapshotOf({ coupons: [] }));

    await coupons.getUserCoupons("u1");
    await coupons.getUserCoupons("u2");
    await coupons.createCoupon("u3", makeCoupon() as never);

    expect(mocks.getFirestore).toHaveBeenCalledTimes(1);
  });
});

describe("createCoupon", () => {
  it("appends the coupon to the user's coupons array with arrayUnion", async () => {
    const coupon = makeCoupon();

    await coupons.createCoupon("user-1", coupon as never);

    expect(mocks.collection).toHaveBeenCalledWith("users");
    expect(mocks.doc).toHaveBeenCalledWith("user-1");
    expect(mocks.arrayUnion).toHaveBeenCalledWith(coupon);
    expect(mocks.userRef.update).toHaveBeenCalledWith({
      coupons: { op: "arrayUnion", items: [coupon] },
    });
  });

  it("propagates Firestore errors (e.g. the user document does not exist)", async () => {
    const error = Object.assign(new Error("5 NOT_FOUND"), { code: 5 });
    mocks.userRef.update.mockRejectedValueOnce(error);

    await expect(coupons.createCoupon("missing", makeCoupon() as never)).rejects.toBe(error);
  });
});

describe("getUserCoupons", () => {
  it("returns the coupons stored on the user document", async () => {
    const list = [makeCoupon(), makeCoupon({ coupon: "0xcoupon2", txHash: "0xtx2" })];
    mocks.userRef.get.mockResolvedValue(snapshotOf({ name: "Alice", coupons: list }));

    const result = await coupons.getUserCoupons("user-1");

    expect(mocks.collection).toHaveBeenCalledWith("users");
    expect(mocks.doc).toHaveBeenCalledWith("user-1");
    expect(result).toEqual(list);
  });

  it("currently returns undefined (not []) when the user has no coupons field", async () => {
    mocks.userRef.get.mockResolvedValue(snapshotOf({ name: "Alice" }));

    await expect(coupons.getUserCoupons("user-1")).resolves.toBeUndefined();
  });

  it("currently returns undefined when the user document does not exist", async () => {
    mocks.userRef.get.mockResolvedValue(snapshotOf(undefined));

    await expect(coupons.getUserCoupons("ghost")).resolves.toBeUndefined();
  });

  it("propagates Firestore errors", async () => {
    mocks.userRef.get.mockRejectedValue(new Error("unavailable"));

    await expect(coupons.getUserCoupons("user-1")).rejects.toThrow("unavailable");
  });

  // BUG: the whole user document, including each coupon's private key, is
  // written to the logs. Remove `.fails` after removing the console.log.
  it.fails("does not log coupon private keys", async () => {
    mocks.userRef.get.mockResolvedValue(
      snapshotOf({ coupons: [makeCoupon({ key: "0xSUPERSECRETKEY" })] })
    );

    await coupons.getUserCoupons("user-1");

    expect(JSON.stringify(vi.mocked(console.log).mock.calls)).not.toContain("0xSUPERSECRETKEY");
  });
});

describe("getUserCouponByTransaction", () => {
  const list = [
    makeCoupon({ coupon: "0xa", txHash: "0xtx-a" }),
    makeCoupon({ coupon: "0xb", txHash: "0xtx-b" }),
  ];

  it("returns the coupon created for that transaction", async () => {
    mocks.userRef.get.mockResolvedValue(snapshotOf({ coupons: list }));

    const result = await coupons.getUserCouponByTransaction("user-1", "0xtx-b");

    expect(mocks.doc).toHaveBeenCalledWith("user-1");
    expect(result).toEqual(list[1]);
  });

  it("returns undefined when no coupon matches", async () => {
    mocks.userRef.get.mockResolvedValue(snapshotOf({ coupons: list }));

    await expect(coupons.getUserCouponByTransaction("user-1", "0xother")).resolves.toBeUndefined();
  });

  it.each([
    ["has no coupons field", { name: "Alice" }],
    ["has an empty coupons array", { coupons: [] }],
    ["does not exist", undefined],
  ])("returns undefined when the user %s", async (_name, data) => {
    mocks.userRef.get.mockResolvedValue(snapshotOf(data));

    await expect(coupons.getUserCouponByTransaction("user-1", "0xtx-a")).resolves.toBeUndefined();
  });

  it("matches transaction hashes exactly (case-sensitive)", async () => {
    mocks.userRef.get.mockResolvedValue(snapshotOf({ coupons: list }));

    await expect(coupons.getUserCouponByTransaction("user-1", "0xTX-A")).resolves.toBeUndefined();
  });

  it("returns the first match when several coupons share a transaction hash", async () => {
    const dupes = [makeCoupon({ coupon: "0x1", txHash: "0xdup" }), makeCoupon({ coupon: "0x2", txHash: "0xdup" })];
    mocks.userRef.get.mockResolvedValue(snapshotOf({ coupons: dupes }));

    const result = await coupons.getUserCouponByTransaction("user-1", "0xdup");

    expect(result?.coupon).toBe("0x1");
  });
});

describe("couponUsed", () => {
  const stored = () => [
    makeCoupon({ coupon: "0xa", txHash: "0xtx-a" }),
    makeCoupon({ coupon: "0xb", txHash: "0xtx-b" }),
    makeCoupon({ coupon: "0xc", txHash: "0xtx-c" }),
  ];

  it("marks only the matching coupon as used and returns it", async () => {
    const original = stored();
    mocks.tx.get.mockResolvedValue(snapshotOf({ coupons: stored() }));

    const result = await coupons.couponUsed("user-1", "0xb");

    expect(result).toEqual({ ...original[1], wasUsed: true });
    expect(mocks.tx.update).toHaveBeenCalledTimes(1);
    expect(mocks.tx.update).toHaveBeenCalledWith(mocks.userRef, {
      coupons: [original[0], { ...original[1], wasUsed: true }, original[2]],
    });
  });

  it("runs the read and the write inside one transaction on the user's document", async () => {
    mocks.tx.get.mockResolvedValue(snapshotOf({ coupons: stored() }));

    await coupons.couponUsed("user-1", "0xa");

    expect(mocks.runTransaction).toHaveBeenCalledTimes(1);
    expect(mocks.doc).toHaveBeenCalledWith("user-1");
    expect(mocks.tx.get).toHaveBeenCalledWith(mocks.userRef);
    expect(mocks.userRef.update).not.toHaveBeenCalled(); // no write outside the transaction
  });

  it("is a no-op rewrite for a coupon that is already marked used (does not reject)", async () => {
    mocks.tx.get.mockResolvedValue(
      snapshotOf({ coupons: [makeCoupon({ coupon: "0xa", wasUsed: true })] })
    );

    const result = await coupons.couponUsed("user-1", "0xa");

    expect(result.wasUsed).toBe(true);
  });

  it("only looks at the calling user's own coupons", async () => {
    mocks.tx.get.mockResolvedValue(snapshotOf({ coupons: stored() }));

    await expect(coupons.couponUsed("user-2", "0xfrom-another-user")).rejects.toThrow(
      "Coupon not found"
    );

    expect(mocks.doc).toHaveBeenCalledWith("user-2");
  });

  it("throws 'Coupon not found' and writes nothing for an unknown coupon", async () => {
    mocks.tx.get.mockResolvedValue(snapshotOf({ coupons: stored() }));

    await expect(coupons.couponUsed("user-1", "0xmissing")).rejects.toThrow("Coupon not found");

    expect(mocks.tx.update).not.toHaveBeenCalled();
  });

  it("throws 'Coupon not found' for an empty coupon list", async () => {
    mocks.tx.get.mockResolvedValue(snapshotOf({ coupons: [] }));

    await expect(coupons.couponUsed("user-1", "0xa")).rejects.toThrow("Coupon not found");
  });

  it.each([
    ["has no coupons field", { name: "Alice" }],
    ["does not exist", undefined],
  ])("currently throws a TypeError, not 'Coupon not found', when the user %s", async (_name, data) => {
    mocks.tx.get.mockResolvedValue(snapshotOf(data));

    await expect(coupons.couponUsed("user-1", "0xa")).rejects.toThrow(TypeError);

    expect(mocks.tx.update).not.toHaveBeenCalled();
  });

  it("propagates transaction failures", async () => {
    mocks.runTransaction.mockRejectedValueOnce(new Error("aborted: too much contention"));

    await expect(coupons.couponUsed("user-1", "0xa")).rejects.toThrow("too much contention");
  });
});