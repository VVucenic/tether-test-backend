// functions/test/service/util.test.ts
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const mocks = vi.hoisted(() => {
  const walletCtor = vi.fn();
  const getAccount = vi.fn();
  class FakeWalletManagerEvm {
    constructor(seed: string, options: unknown) {
      walletCtor(seed, options);
    }
    getAccount(index: number) {
      return getAccount(index);
    }
  }
  return {
    request: vi.fn(),
    walletCtor,
    getAccount,
    FakeWalletManagerEvm,
    config: {
      RPC: { ETH_URL: "https://rpc.example" },
      ENCRYPTION_KEY: undefined as string | undefined,
    },
  };
});

vi.mock("gaxios", () => ({ request: mocks.request }));
vi.mock("@tetherto/wdk-wallet-evm", () => ({
  default: mocks.FakeWalletManagerEvm,
  WalletAccountEvm: class {},
}));
vi.mock(import("../../src/config"), () => ({
  default: mocks.config as never,
}));

import {
  rpc,
  encode,
  tokenDecimals,
  openAccount,
  send,
  encrypt,
  decrypt,
} from "../../src/service/util";

const KEY = "a1".repeat(32); // 32 bytes as hex
const ZEROS = (n: number) => "0".repeat(n);

const rpcOk = (result: unknown) =>
  mocks.request.mockResolvedValueOnce({
    status: 200,
    data: { jsonrpc: "2.0", id: 1, result },
  });

const sentBody = (callIndex = 0) =>
  JSON.parse(mocks.request.mock.calls[callIndex][0].body);

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  mocks.request.mockReset();
  mocks.getAccount.mockReset();
  mocks.walletCtor.mockReset();
  mocks.config.RPC.ETH_URL = "https://rpc.example";
  mocks.config.ENCRYPTION_KEY = KEY;
});

describe("rpc", () => {
  it("POSTs a JSON-RPC 2.0 request to the configured URL and returns the result", async () => {
    rpcOk("0x10");

    const result = await rpc("eth_blockNumber", ["a", 1]);

    expect(result).toBe("0x10");
    expect(mocks.request).toHaveBeenCalledTimes(1);
    const call = mocks.request.mock.calls[0][0];
    expect(call.url).toBe("https://rpc.example");
    expect(call.method).toBe("POST");
    expect(call.headers).toEqual({ "content-type": "application/json" });
    expect(sentBody()).toEqual({
      jsonrpc: "2.0",
      id: 1,
      method: "eth_blockNumber",
      params: ["a", 1],
    });
  });

  it("defaults params to an empty array", async () => {
    rpcOk("0x1");

    await rpc("eth_chainId");

    expect(sentBody().params).toEqual([]);
  });

  it("returns null results as-is (e.g. receipt not mined yet)", async () => {
    rpcOk(null);

    await expect(rpc("eth_getTransactionReceipt", ["0xhash"])).resolves.toBeNull();
  });

  it("throws on a non-200 HTTP status", async () => {
    mocks.request.mockResolvedValueOnce({ status: 503, data: {} });

    await expect(rpc("eth_chainId")).rejects.toThrow("RPC HTTP 503");
  });

  it("throws the JSON-RPC error message when the node returns an error", async () => {
    mocks.request.mockResolvedValueOnce({
      status: 200,
      data: { error: { code: -32000, message: "insufficient funds" } },
    });

    await expect(rpc("eth_sendRawTransaction")).rejects.toThrow("insufficient funds");
  });

  it("propagates network errors", async () => {
    mocks.request.mockRejectedValueOnce(new Error("ECONNRESET"));

    await expect(rpc("eth_chainId")).rejects.toThrow("ECONNRESET");
  });
});

describe("encode.register", () => {
  it("encodes selector + padded address + padded units", () => {
    const coupon = "0x" + "ab".repeat(20);

    expect(encode.register(coupon, 255n)).toBe(
      "0x6d705ebb" + ZEROS(24) + "ab".repeat(20) + ZEROS(62) + "ff"
    );
  });

  it("lowercases mixed-case (checksummed) addresses", () => {
    const encoded = encode.register("0x" + "AbCd".repeat(10), 1n);

    expect(encoded).toBe(
      "0x6d705ebb" + ZEROS(24) + "abcd".repeat(10) + ZEROS(63) + "1"
    );
  });

  it("encodes zero units", () => {
    expect(encode.register("0x" + "11".repeat(20), 0n)).toBe(
      "0x6d705ebb" + ZEROS(24) + "11".repeat(20) + ZEROS(64)
    );
  });

  it("encodes large unit values (1e18)", () => {
    const encoded = encode.register("0x" + "11".repeat(20), 10n ** 18n);

    expect(encoded.endsWith(ZEROS(64 - 16) + "de0b6b3a7640000")).toBe(true);
  });

  it("always produces selector + 2 words (138 chars)", () => {
    expect(encode.register("0x" + "11".repeat(20), 123456789n)).toHaveLength(2 + 8 + 64 + 64);
  });

  it.each([
    "",
    "0x",
    "0x1234",
    "ab".repeat(20), // no 0x prefix
    "0x" + "zz".repeat(20), // not hex
    "0x" + "ab".repeat(21), // too long
    " 0x" + "ab".repeat(20), // whitespace
  ])("rejects bad address %j", (bad) => {
    expect(() => encode.register(bad, 1n)).toThrow(/Bad address/);
  });
});

describe("encode.claim", () => {
  it("encodes a 65-byte signature: offset, length, data padded to 32-byte multiple", () => {
    const signature = "0x" + "11".repeat(65);

    expect(encode.claim(signature)).toBe(
      "0xc63ff8dd" +
        ZEROS(62) + "20" + // offset = 32
        ZEROS(62) + "41" + // length = 65
        "11".repeat(65) + ZEROS(62) // 130 hex chars padded to 192
    );
  });

  it("does not pad a signature that is already a multiple of 32 bytes", () => {
    const signature = "0x" + "22".repeat(64);

    expect(encode.claim(signature)).toBe(
      "0xc63ff8dd" + ZEROS(62) + "20" + ZEROS(62) + "40" + "22".repeat(64)
    );
  });

  it("pads a 1-byte payload to a full word", () => {
    expect(encode.claim("0xff")).toBe(
      "0xc63ff8dd" + ZEROS(62) + "20" + ZEROS(63) + "1" + "ff" + ZEROS(62)
    );
  });

  it("produces data whose length after the selector is a multiple of 64 hex chars", () => {
    for (const bytes of [1, 31, 32, 33, 64, 65, 100]) {
      const encoded = encode.claim("0x" + "ab".repeat(bytes));

      expect((encoded.length - 10) % 64).toBe(0);
    }
  });
});

describe("tokenDecimals", () => {
  const CONTRACT = "0x" + "c0".repeat(20);
  const TOKEN = "0x" + "ab".repeat(20);

  it("reads the token address from the coupon contract, then its decimals", async () => {
    rpcOk("0x" + ZEROS(24) + "ab".repeat(20));
    rpcOk("0x" + ZEROS(62) + "06");

    const decimals = await tokenDecimals(CONTRACT);

    expect(decimals).toBe(6);
    expect(mocks.request).toHaveBeenCalledTimes(2);
    expect(sentBody(0)).toMatchObject({
      method: "eth_call",
      params: [{ to: CONTRACT, data: "0xfc0c546a" }, "latest"],
    });
    expect(sentBody(1)).toMatchObject({
      method: "eth_call",
      params: [{ to: TOKEN, data: "0x313ce567" }, "latest"],
    });
  });

  it("returns a number, including for 18 decimals", async () => {
    rpcOk("0x" + ZEROS(24) + "ab".repeat(20));
    rpcOk("0x" + ZEROS(62) + "12");

    const decimals = await tokenDecimals(CONTRACT);

    expect(decimals).toBe(18);
    expect(typeof decimals).toBe("number");
  });

  it("throws a helpful error when the coupon contract does not answer", async () => {
    rpcOk("0x");

    await expect(tokenDecimals(CONTRACT)).rejects.toThrow(
      `No contract answered at ${CONTRACT}`
    );
    expect(mocks.request).toHaveBeenCalledTimes(1);
  });

  it("throws when the token contract does not answer", async () => {
    rpcOk("0x" + ZEROS(24) + "ab".repeat(20));
    rpcOk("0x");

    await expect(tokenDecimals(CONTRACT)).rejects.toThrow(
      `No contract answered at ${TOKEN}`
    );
  });
});

describe("openAccount", () => {
  it("creates a wallet manager with the RPC provider and a 0.01 ETH fee cap", async () => {
    mocks.getAccount.mockResolvedValue("account-0");

    await openAccount("seed phrase");

    expect(mocks.walletCtor).toHaveBeenCalledTimes(1);
    expect(mocks.walletCtor).toHaveBeenCalledWith("seed phrase", {
      provider: "https://rpc.example",
      transactionMaxFee: 10n ** 16n,
    });
  });

  it("returns the wallet and its first account", async () => {
    mocks.getAccount.mockResolvedValue("account-0");

    const { wallet, account } = await openAccount("seed");

    expect(mocks.getAccount).toHaveBeenCalledWith(0);
    expect(account).toBe("account-0");
    expect(wallet).toBeInstanceOf(mocks.FakeWalletManagerEvm);
  });

  it("propagates errors from getAccount", async () => {
    mocks.getAccount.mockRejectedValue(new Error("bad seed"));

    await expect(openAccount("seed")).rejects.toThrow("bad seed");
  });
});

describe("send", () => {
  const HASH = "0xtxhash";
  const makeAccount = () => ({
    sendTransaction: vi.fn().mockResolvedValue({ hash: HASH }),
  });

  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("sends a zero-value transaction with the given data and returns the hash once mined", async () => {
    const account = makeAccount();
    rpcOk({ status: "0x1" });

    const hash = await send(account as never, "0xto", "0xdata");

    expect(hash).toBe(HASH);
    expect(account.sendTransaction).toHaveBeenCalledWith({
      to: "0xto",
      value: 0n,
      data: "0xdata",
    });
    expect(sentBody()).toMatchObject({
      method: "eth_getTransactionReceipt",
      params: [HASH],
    });
  });

  it("polls every 2 seconds until the receipt appears", async () => {
    const account = makeAccount();
    rpcOk(null);
    rpcOk(null);
    rpcOk({ status: "0x1" });

    const promise = send(account as never, "0xto", "0xdata");
    await vi.advanceTimersByTimeAsync(2000);
    expect(mocks.request).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(2000);

    await expect(promise).resolves.toBe(HASH);
    expect(mocks.request).toHaveBeenCalledTimes(3);
  });

  it("throws when the transaction was mined but failed", async () => {
    const account = makeAccount();
    rpcOk({ status: "0x0" });

    await expect(send(account as never, "0xto", "0xdata")).rejects.toThrow(
      `Transaction failed: ${HASH}`
    );
  });

  it("gives up after 90 polls (3 minutes) with a 'still pending' error", async () => {
    const account = makeAccount();
    mocks.request.mockResolvedValue({ status: 200, data: { result: null } });

    const assertion = expect(send(account as never, "0xto", "0xdata")).rejects.toThrow(
      `Still pending, check later: ${HASH}`
    );
    await vi.advanceTimersByTimeAsync(90 * 2000);

    await assertion;
    expect(mocks.request).toHaveBeenCalledTimes(90);
  });

  it("does not poll when sending the transaction fails", async () => {
    const account = makeAccount();
    account.sendTransaction.mockRejectedValue(new Error("fee too high"));

    await expect(send(account as never, "0xto", "0xdata")).rejects.toThrow("fee too high");

    expect(mocks.request).not.toHaveBeenCalled();
  });

  it("propagates RPC errors while polling instead of retrying", async () => {
    const account = makeAccount();
    mocks.request.mockResolvedValueOnce({ status: 500, data: {} });

    await expect(send(account as never, "0xto", "0xdata")).rejects.toThrow("RPC HTTP 500");

    expect(mocks.request).toHaveBeenCalledTimes(1);
  });
});

describe("encrypt / decrypt", () => {
  it.each([
    ["ascii", "my secret seed phrase"],
    ["unicode", "héllo wörld 🔐 日本語"],
    ["empty string", ""],
    ["long text", "x".repeat(10_000)],
  ])("round-trips %s", (_name, plain) => {
    expect(decrypt(encrypt(plain))).toBe(plain);
  });

  it("outputs base64 of iv(12) + tag(16) + ciphertext", () => {
    const plain = "hello";

    const encrypted = encrypt(plain);

    expect(encrypted).toMatch(/^[A-Za-z0-9+/]+={0,2}$/);
    expect(Buffer.from(encrypted, "base64")).toHaveLength(12 + 16 + Buffer.byteLength(plain));
  });

  it("uses a fresh IV each time, so the same input encrypts differently", () => {
    const a = encrypt("same input");
    const b = encrypt("same input");

    expect(a).not.toBe(b);
    expect(decrypt(a)).toBe("same input");
    expect(decrypt(b)).toBe("same input");
  });

  it("produces a payload that standard AES-256-GCM can decrypt (format contract)", () => {
    const buf = Buffer.from(encrypt("interop"), "base64");
    const decipher = createDecipheriv("aes-256-gcm", Buffer.from(KEY, "hex"), buf.subarray(0, 12), {
      authTagLength: 16,
    });
    decipher.setAuthTag(buf.subarray(12, 28));

    const plain = Buffer.concat([decipher.update(buf.subarray(28)), decipher.final()]);

    expect(plain.toString("utf8")).toBe("interop");
  });

  it("decrypts a payload built independently with node crypto", () => {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", Buffer.from(KEY, "hex"), iv);
    const data = Buffer.concat([cipher.update("external", "utf8"), cipher.final()]);
    const payload = Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64");

    expect(decrypt(payload)).toBe("external");
  });

  describe("tamper and key handling", () => {
    const tampered = (index: number | "last") => {
      const buf = Buffer.from(encrypt("secret value"), "base64");
      buf[index === "last" ? buf.length - 1 : index] ^= 0xff;
      return buf.toString("base64");
    };

    it("rejects modified ciphertext", () => {
      expect(() => decrypt(tampered("last"))).toThrow();
    });

    it("rejects a modified auth tag", () => {
      expect(() => decrypt(tampered(12))).toThrow();
    });

    it("rejects a modified IV", () => {
      expect(() => decrypt(tampered(0))).toThrow();
    });

    it("rejects a truncated payload", () => {
      const truncated = Buffer.from(encrypt("secret value"), "base64").subarray(0, 20);

      expect(() => decrypt(truncated.toString("base64"))).toThrow();
    });

    it("rejects garbage input", () => {
      expect(() => decrypt("not-a-valid-payload")).toThrow();
      expect(() => decrypt("")).toThrow();
    });

    it("cannot decrypt with a different key", () => {
      const encrypted = encrypt("secret value");
      mocks.config.ENCRYPTION_KEY = "b2".repeat(32);

      expect(() => decrypt(encrypted)).toThrow();
    });

    it("throws when ENCRYPTION_KEY is not configured", () => {
      mocks.config.ENCRYPTION_KEY = undefined;

      expect(() => encrypt("x")).toThrow();
      expect(() => decrypt("AAAA")).toThrow();
    });

    it("throws when the key is not 32 bytes", () => {
      mocks.config.ENCRYPTION_KEY = "a1".repeat(16); // AES-128 sized

      expect(() => encrypt("x")).toThrow();
    });
  });
});