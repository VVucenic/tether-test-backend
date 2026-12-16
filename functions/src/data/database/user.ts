
import { DocumentData, Firestore, getFirestore, QueryDocumentSnapshot } from "firebase-admin/firestore";
import { UserCreatedData } from "../model/user-created-data";
import { UserBackupData } from "../model/user-backup";

let db: Firestore;
function _initDb() {
  if (!db) {
    db = getFirestore();
  }
}

export async function storeUserData(uid: string, userData: UserCreatedData): Promise<void> {
  _initDb();
  const userRef = db.collection("users").doc(uid);
  for (const index in userData.publicAddresses) {
    userData.publicAddresses[index].address = userData.publicAddresses[index].address.toUpperCase();
  }
  await userRef.set(userData);
}

export async function storeBackupData(uid: string, userData: UserBackupData): Promise<void> {
  _initDb();
  const userRef = db.collection("users").doc(uid);
  await userRef.update({ ...userData });
}

export async function findUserByAddress(network: string, address: string): Promise<QueryDocumentSnapshot<DocumentData, DocumentData> | undefined> {
  console.log("checking address", { network, address: address.toUpperCase() })
  _initDb();
  const user = await db
    .collection("users")
    .where("publicAddresses", "array-contains", { network, address: address.toUpperCase() })
    .limit(1)
    .get();
  if (user.empty) {
    return;
  }
  return user.docs[0];
}
