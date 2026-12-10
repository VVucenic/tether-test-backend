// Owner: node create.mjs <count> <amount>
import { WalletAccountEvm } from "@tetherto/wdk-wallet-evm";
import { randomBytes } from "node:crypto";
import config from "../config";
import { decrypt, encode, openAccount, send, tokenDecimals } from "./util";
import { createCoupon, getUserCouponByTransaction } from "../data/database/coupon";
import { defineSecret } from "firebase-functions/params";

export async function crateCoupon(userId: string, amount: string, txHash: string) {

    const contract = config.COUPON.CONTRACT;
    if (!contract) {
        console.log("Contract not defined");
        return;
    }
    const decimals = await tokenDecimals(contract);

    const oldCoupon = await getUserCouponByTransaction(userId, txHash);
    if(oldCoupon) {
        console.log("Coupon for transaction exists", { userId, txHash })
        return;
    }

    const match = /^(\d+)(?:\.(\d+))?$/.exec(amount);
    if (!match) {
        console.log(`Amount is is not formatted correctly: ${amount}`);
        return;
    }
    const units = BigInt(match[1] + (match[2] ?? "").padEnd(decimals, "0"));
    if (units === BigInt(0)) throw new Error("Amount must be above zero");

    const seed = defineSecret(config.SECRET.SEED_KEY!);
    if(!seed){
        console.log('Missing seed key');
        return;
    }
    const decryptedKey = decrypt(seed.value());
    const { account } = await openAccount(decryptedKey);
    const key = "0x" + randomBytes(32).toString("hex");
    const coupon = await WalletAccountEvm.fromPrivateKey(key).getAddress();

    // Save before registering, so a crash never loses a coupon.
    await createCoupon(userId, {
        coupon,
        fullAmount: Number.parseFloat(amount),
        key,
        contract,
        txHash,
        wasUsed: false,
    });
    await send(account, contract, encode.register(coupon, units));
    console.log(`Coupon created: ${coupon}`)
}