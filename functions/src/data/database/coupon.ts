import { FieldValue, Firestore, getFirestore } from "firebase-admin/firestore";
import { UserCoupon } from "../model/user-coupon";

let db: Firestore;
function _initDb() {
    if (!db) {
        db = getFirestore();
    }
}

export async function createCoupon(userId: string, coupon: UserCoupon) {
    _initDb();
    await db
        .collection("users")
        .doc(userId)
        .update({
            coupons: FieldValue.arrayUnion(coupon)
        });
}

export async function getUserCoupons(userId: string): Promise<UserCoupon[]> {
    _initDb();
    const snapshot = await db
        .collection("users")
        .doc(userId)
        .get();
    const data = snapshot.data();
    console.log("data", data)
    return data?.coupons;
}

export async function getUserCouponByTransaction(userId: string, txHash: string): Promise<UserCoupon | undefined> {
    _initDb();
    const snapshot = await db
        .collection("users")
        .doc(userId)
        .get();
    return snapshot.data()?.coupons.find((coupon: UserCoupon) => coupon.txHash === txHash);
}

export async function couponUsed(userId: string, coupon: string): Promise<UserCoupon> {
    _initDb();
    const userRef = db
        .collection("users")
        .doc(userId);
    return db.runTransaction(async (tx) => {
        const snapshot = await tx.get(userRef);
        const coupons: UserCoupon[] = snapshot.data()?.coupons;

        const index = coupons.findIndex((c) => c.coupon === coupon);
        if (index === -1) throw new Error("Coupon not found");

        const updated = { 
            ...coupons[index], 
            wasUsed: true,
        };
        coupons[index] = updated;

        tx.update(userRef, { coupons });

        return updated;
    });
}