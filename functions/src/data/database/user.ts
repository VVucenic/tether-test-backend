
import { getFirestore } from "firebase-admin/firestore";
import { UserCreatedData } from "../model/user-created-data";


export async function storeUserData(uid: string, userData: UserCreatedData): Promise<void> {
    const db = getFirestore();
    const userRef = db.collection("users").doc(uid);
    await userRef.set(userData);
}