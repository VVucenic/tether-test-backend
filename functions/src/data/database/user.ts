
import { DocumentData, Firestore, getFirestore, QueryDocumentSnapshot } from "firebase-admin/firestore";
import { UserCreatedData } from "../model/user-created-data";

let db: Firestore;
function _initDb() {
    if (!db) {
        db = getFirestore();
    }
}

export async function storeUserData(uid: string, userData: UserCreatedData): Promise<void> {
    _initDb();
    const userRef = db.collection("users").doc(uid);
    await userRef.set(userData);
}

export async function findUserByAddress(network: string, address: string): Promise<QueryDocumentSnapshot<DocumentData, DocumentData> | undefined> {
    _initDb();
    const user = await db
        .collection("users")
        .where("publicAddress", "array-contains", {network, address})
        .limit(1)
        .get();
    if(user.empty) {
        return;
    }
    return user.docs[0];
}