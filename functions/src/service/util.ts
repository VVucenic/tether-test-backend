import { request } from "gaxios";
import config from "../config";
import WalletManagerEvm, { WalletAccountEvm } from "@tetherto/wdk-wallet-evm";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

// First 4 bytes of keccak256 of each function signature.
const SELECTOR = {
  register: "0x6d705ebb",
  claim: "0xc63ff8dd",
  coupons: "0x723a1e39",
  token: "0xfc0c546a",
  decimals: "0x313ce567",
};

export async function rpc(method: string, params = <any>[]): Promise<any> {
  const response = await request({
    url: config.RPC.ETH_URL,
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  if (response.status !== 200) throw new Error(`RPC HTTP ${response.status}`);
  console.log("RPC response", response.data);
  const data: any = response.data;
  if (data.error) throw new Error(data.error.message);
  return data.result;
}


// Minimal ABI encoding, only for the calls this project makes.
const word = (hex: string) => hex.replace(/^0x/, "").toLowerCase().padStart(64, "0");
const address = (a: string) => {
  if (!/^0x[0-9a-fA-F]{40}$/.test(a)) throw new Error(`Bad address: ${a}`);
  return word(a);
};
export const encode = {
  register: (coupon: string, units: BigInt) => SELECTOR.register + address(coupon) + word(units.toString(16)),
  claim: (signature: string) => {
    const hex = signature.slice(2);
    // offset, byte length, then the data padded to a multiple of 32 bytes
    return SELECTOR.claim + word("20") + word((hex.length / 2).toString(16)) +
      hex.padEnd(Math.ceil(hex.length / 64) * 64, "0");
  },
};

async function read(to: string, data: string): Promise<string> {
  const result = await rpc("eth_call", [{ to, data }, "latest"]);
  if (result === "0x") throw new Error(`No contract answered at ${to}. Check the address and network.`);
  return result;
}

export const tokenDecimals = async (c: string) => {
  const token = "0x" + (await read(c, SELECTOR.token)).slice(-40);
  return Number(BigInt(await read(token, SELECTOR.decimals)));
};


export async function openAccount(seed: string) {
  const wallet = new WalletManagerEvm(seed, {
    provider: config.RPC.ETH_URL,
    transactionMaxFee: BigInt(10) ** BigInt(16), // refuse fees above 0.01 ETH
  });
  return { wallet, account: await wallet.getAccount(0) };
}

export async function send(account: WalletAccountEvm, to: string, data: string) {
  const { hash } = await account.sendTransaction({ to, value: BigInt(0), data });
  for (let i = 0; i < 90; i++) {
    const receipt = await rpc("eth_getTransactionReceipt", [hash]);
    if (receipt) {
      if (BigInt(receipt.status) !== BigInt(1)) throw new Error(`Transaction failed: ${hash}`);
      return hash;
    }
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  throw new Error(`Still pending, check later: ${hash}`);
}

export function encrypt(plainText: string): string {
  const key = Buffer.from(config.ENCRYPTION_KEY!, "hex");
  const iv = randomBytes(12); // new IV for every encryption
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const data = Buffer.concat([cipher.update(plainText, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();

  return Buffer.concat([iv, tag, data]).toString("base64");
}

export function decrypt(payload: string): string {
  const key = Buffer.from(config.ENCRYPTION_KEY!, "hex");
  const buf = Buffer.from(payload, "base64");
  const iv = buf.subarray(0, 12);
  const tag = buf.subarray(12, 28);
  const data = buf.subarray(28);

  const decipher = createDecipheriv("aes-256-gcm", key, iv, { authTagLength: 16 });
  decipher.setAuthTag(tag);

  return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
}