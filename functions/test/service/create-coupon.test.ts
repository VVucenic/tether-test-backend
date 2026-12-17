// functions/test/service/createcoupon.test.ts
import { describe, it, expect, vi, beforeEach } from "vitest";

const mocks = vi.hoisted(() => ({
  config: { COUPON: { CONTRACT: "0xcontract" as string | undefined } },
  tokenDecimals: vi.fn(),
  decrypt: vi.fn(),
  openAccount: vi.fn(),
  send: vi.fn(),
  register: vi.fn(),
  createCoupon: vi.fn(),
  getUserCouponByTransaction: vi.fn(),
  fromPrivateKey: vi.fn(),
  getAddress: vi.fn(),
  secretValue: vi.fn(),
  defineSecret: vi.fn(),
}));

vi.mock(import("../../src/config"), () => ({
  default: mocks.config as never,
}));
vi.mock(import("../../src/service/util"), () => ({
  decrypt: mocks.decrypt,
  openAccount: mocks.openAccount,
  send: mocks.send,
  tokenDecimals: mocks.tokenDecimals,
  encode: { register: mocks.register } as never,
}));
vi.mock(import("../../src/data/database/coupon"), () => ({
  createCoupon: mocks.createCoupon,
  getUserCouponByTransaction: mocks.getUserCouponByTransaction,
}));
vi.mock("@tetherto/wdk-wallet-evm", () => ({
  WalletAccountEvm: { fromPrivateKey: mocks.fromPrivateKey },
}));
vi.mock("firebase-functions/params", () => ({
  defineSecret: mocks.defineSecret,
}));

import { crateCoupon } from "../../src/service/create-coupon";

const USER_ID = "user-1";
const TX_HASH = "0xhash";
const COUPON_ADDRESS = "0xcouponAddress";
const KEY_PATTERN = /^0x[0-9a-f]{64}$/;

const savedCoupon = () => mocks.createCoupon.mock.calls[0][1];

describe("crateCoupon", () => {
  beforeEach(() => {
    vi.spyOn(console, "log").mockImplementation(() => {});

    mocks.config.COUPON.CONTRACT = "0xcontract";
    mocks.tokenDecimals.mockResolvedValue(6);
    mocks.getUserCouponByTransaction.mockResolvedValue(null);
    mocks.secretValue.mockReturnValue("encrypted-seed");
    mocks.defineSecret.mockReturnValue({ value: mocks.secretValue });
    mocks.decrypt.mockReturnValue("decrypted-seed");
    mocks.openAccount.mockResolvedValue({ account: "owner-account" });
    mocks.getAddress.mockResolvedValue(COUPON_ADDRESS);
    mocks.fromPrivateKey.mockReturnValue({ getAddress: mocks.getAddress });
    mocks.register.mockReturnValue("0xencoded");
    mocks.createCoupon.mockResolvedValue(undefined);
    mocks.send.mockResolvedValue(undefined);
  });

  describe("happy path", () => {
    it("saves the coupon and registers it on-chain", async () => {
      await crateCoupon(USER_ID, "1.5", TX_HASH);

      expect(mocks.createCoupon).toHaveBeenCalledTimes(1);
      expect(mocks.createCoupon).toHaveBeenCalledWith(USER_ID, {
        coupon: COUPON_ADDRESS,
        fullAmount: 1.5,
        key: expect.stringMatching(KEY_PATTERN),
        contract: "0xcontract",
        txHash: TX_HASH,
        wasUsed: false,
      });
      expect(mocks.send).toHaveBeenCalledTimes(1);
      expect(mocks.send).toHaveBeenCalledWith("owner-account", "0xcontract", "0xencoded");
    });

    it("derives the coupon address from the same private key it stores", async () => {
      await crateCoupon(USER_ID, "1", TX_HASH);

      expect(mocks.fromPrivateKey).toHaveBeenCalledWith(savedCoupon().key);
    });

    it("decrypts the seed secret and opens the owner account with it", async () => {
      await crateCoupon(USER_ID, "1", TX_HASH);

      expect(mocks.defineSecret).toHaveBeenCalledWith("SEED_KEY");
      expect(mocks.decrypt).toHaveBeenCalledWith("encrypted-seed");
      expect(mocks.openAccount).toHaveBeenCalledWith("decrypted-seed");
    });

    it("generates a different private key for each coupon", async () => {
      await crateCoupon(USER_ID, "1", "0xtx1");
      await crateCoupon(USER_ID, "1", "0xtx2");

      const [first, second] = mocks.createCoupon.mock.calls.map((c) => c[1].key);
      expect(first).not.toBe(second);
    });

    it("looks up existing coupons by user and transaction hash", async () => {
      await crateCoupon(USER_ID, "1", TX_HASH);

      expect(mocks.getUserCouponByTransaction).toHaveBeenCalledWith(USER_ID, TX_HASH);
    });
  });

  describe("amount to token units", () => {
    it.each([
      { decimals: 6, amount: "5", units: 5_000_000n },
      { decimals: 6, amount: "1.5", units: 1_500_000n },
      { decimals: 6, amount: "0.000001", units: 1n },
      { decimals: 6, amount: "100", units: 100_000_000n },
      { decimals: 6, amount: "0.05", units: 50_000n },
      { decimals: 18, amount: "1", units: 10n ** 18n },
      { decimals: 18, amount: "0.7000000000000001", units: 700_000_000_000_000_100n },
      { decimals: 0, amount: "42", units: 42n },
    ])("$amount at $decimals decimals registers $units units", async ({ decimals, amount, units }) => {
      mocks.tokenDecimals.mockResolvedValue(decimals);

      await crateCoupon(USER_ID, amount, TX_HASH);

      expect(mocks.register).toHaveBeenCalledWith(COUPON_ADDRESS, units);
    });
    
    it("truncates fractional digits beyond the token's decimals", async () => {
      mocks.tokenDecimals.mockResolvedValue(6);

      await crateCoupon(USER_ID, "0.7000000000000001", TX_HASH);

      expect(mocks.register).toHaveBeenCalledWith(COUPON_ADDRESS, 700_000n);
    });
  });

  describe("invalid input", () => {
    it.each(["", "abc", "-5", "+5", "1.", ".5", " 5", "5 ", "1e3", "1,5", "0x10"])(
      "ignores malformed amount %j without creating or sending anything",
      async (amount) => {
        await crateCoupon(USER_ID, amount, TX_HASH);

        expect(mocks.createCoupon).not.toHaveBeenCalled();
        expect(mocks.send).not.toHaveBeenCalled();
      }
    );

    it.each(["0", "0.0", "0.000000", "00"])(
      "throws for zero amount %j and creates nothing",
      async (amount) => {
        await expect(crateCoupon(USER_ID, amount, TX_HASH)).rejects.toThrow(
          "Amount must be above zero"
        );

        expect(mocks.createCoupon).not.toHaveBeenCalled();
        expect(mocks.send).not.toHaveBeenCalled();
      }
    );
  });

  describe("early exits", () => {
    it("does nothing when no coupon contract is configured", async () => {
      mocks.config.COUPON.CONTRACT = undefined;

      await crateCoupon(USER_ID, "1", TX_HASH);

      expect(mocks.tokenDecimals).not.toHaveBeenCalled();
      expect(mocks.createCoupon).not.toHaveBeenCalled();
      expect(mocks.send).not.toHaveBeenCalled();
    });

    it("does nothing when a coupon for the transaction already exists", async () => {
      mocks.getUserCouponByTransaction.mockResolvedValue({ coupon: "0xold" });

      await crateCoupon(USER_ID, "1", TX_HASH);

      expect(mocks.createCoupon).not.toHaveBeenCalled();
      expect(mocks.send).not.toHaveBeenCalled();
      expect(mocks.openAccount).not.toHaveBeenCalled();
    });
  });

  describe("failure handling", () => {
    it("saves the coupon before registering it on-chain", async () => {
      await crateCoupon(USER_ID, "1", TX_HASH);

      const saveOrder = mocks.createCoupon.mock.invocationCallOrder[0];
      const sendOrder = mocks.send.mock.invocationCallOrder[0];
      expect(saveOrder).toBeLessThan(sendOrder);
    });

    it("keeps the saved coupon and rejects when the on-chain registration fails", async () => {
      const error = new Error("tx reverted");
      mocks.send.mockRejectedValueOnce(error);

      await expect(crateCoupon(USER_ID, "1", TX_HASH)).rejects.toBe(error);

      expect(mocks.createCoupon).toHaveBeenCalledTimes(1);
    });

    it("does not send anything when saving the coupon fails", async () => {
      const error = new Error("firestore down");
      mocks.createCoupon.mockRejectedValueOnce(error);

      await expect(crateCoupon(USER_ID, "1", TX_HASH)).rejects.toBe(error);

      expect(mocks.send).not.toHaveBeenCalled();
    });

    it("rejects when the seed cannot be decrypted, before creating anything", async () => {
      mocks.decrypt.mockImplementationOnce(() => {
        throw new Error("bad key");
      });

      await expect(crateCoupon(USER_ID, "1", TX_HASH)).rejects.toThrow("bad key");

      expect(mocks.createCoupon).not.toHaveBeenCalled();
      expect(mocks.send).not.toHaveBeenCalled();
    });
  });

  describe("secrets", () => {
    it("never logs the coupon's private key or the decrypted seed", async () => {
      await crateCoupon(USER_ID, "1", TX_HASH);

      const logged = JSON.stringify(vi.mocked(console.log).mock.calls);
      expect(logged).not.toContain(savedCoupon().key);
      expect(logged).not.toContain("decrypted-seed");
    });
  });
});