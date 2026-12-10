import { Firestore, getFirestore } from "firebase-admin/firestore";
import { SupportedToken } from "../model/supported-token";


let db: Firestore;
function _initDb() {
    if (!db) {
        db = getFirestore();
    }
}

export async function getSupportedTokens(): Promise<SupportedToken[]> {
    _initDb();
    const snapshot = await db
        .collection("couponTokens")
        .get()
    return snapshot.docs.map(doc => ({
        address: doc.id,
        percentage: doc.data().percentage
    }));
}