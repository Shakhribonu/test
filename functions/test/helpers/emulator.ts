import { getApps, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

export function ensureFirebaseApp(): void {
  if (getApps().length === 0) {
    initializeApp();
  }
}

export async function clearFirestoreCollections(names: string[]): Promise<void> {
  const db = getFirestore();
  for (const name of names) {
    const snap = await db.collection(name).get();
    await Promise.all(snap.docs.map((doc) => doc.ref.delete()));
  }
}
