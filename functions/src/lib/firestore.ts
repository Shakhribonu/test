import { randomInt } from "node:crypto";
import { getApps, initializeApp, type App } from "firebase-admin/app";
import { getFirestore, Timestamp, type Firestore } from "firebase-admin/firestore";
import type { User, Transaction, CreateTransactionInput } from "./types";

const LINK_CODE_TTL_MS = 15 * 60 * 1000;

// Don't rely on getFirestore()'s implicit lookup of an app named "[DEFAULT]" —
// in onCall functions, the callable framework's own auth verification can
// register an admin app under a different name first, which makes
// getApps().length > 0 while no "[DEFAULT]" app exists. Reuse whatever app is
// already registered, named or not, and pass it explicitly.
function adminApp(): App {
  const apps = getApps();
  return apps.length > 0 ? apps[0] : initializeApp();
}

function db(): Firestore {
  return getFirestore(adminApp());
}

export async function findUserByTelegramId(telegramId: string): Promise<User | null> {
  const snap = await db()
    .collection("users")
    .where("telegramId", "==", telegramId)
    .limit(1)
    .get();

  if (snap.empty) {
    return null;
  }

  const doc = snap.docs[0];
  return { id: doc.id, ...(doc.data() as Omit<User, "id">) };
}

export async function getOrCreateUser(telegramId: string): Promise<User> {
  const existing = await findUserByTelegramId(telegramId);
  if (existing) {
    return existing;
  }

  const ref = db().collection("users").doc();
  const user: Omit<User, "id"> = {
    telegramId,
    currency: "USD",
    createdAt: Timestamp.now(),
  };
  await ref.set(user);
  return { id: ref.id, ...user };
}

export async function createTransaction(input: CreateTransactionInput): Promise<Transaction> {
  const ref = db().collection("transactions").doc();
  const transaction: Omit<Transaction, "id"> = {
    ...input,
    createdAt: Timestamp.now(),
  };
  await ref.set(transaction);
  return { id: ref.id, ...transaction };
}

export async function listTransactions(userId: string, since?: Timestamp): Promise<Transaction[]> {
  let query = db().collection("transactions").where("userId", "==", userId);
  if (since) {
    query = query.where("date", ">=", since);
  }
  const snap = await query.get();
  return snap.docs.map((doc) => ({ id: doc.id, ...(doc.data() as Omit<Transaction, "id">) }));
}

export async function deleteLatestTransaction(userId: string): Promise<Transaction | null> {
  const snap = await db()
    .collection("transactions")
    .where("userId", "==", userId)
    .orderBy("createdAt", "desc")
    .limit(1)
    .get();

  if (snap.empty) {
    return null;
  }

  const doc = snap.docs[0];
  const transaction: Transaction = { id: doc.id, ...(doc.data() as Omit<Transaction, "id">) };
  await doc.ref.delete();
  return transaction;
}

export async function createLinkCode(userId: string): Promise<string> {
  const collection = db().collection("telegram_link_codes");
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = String(randomInt(100000, 1000000));
    const ref = collection.doc(code);
    const existing = await ref.get();
    if (existing.exists) {
      continue;
    }
    await ref.set({
      userId,
      expiresAt: Timestamp.fromMillis(Date.now() + LINK_CODE_TTL_MS),
    });
    return code;
  }
  throw new Error("Failed to generate a unique link code");
}

export async function consumeLinkCode(code: string): Promise<string | null> {
  const ref = db().collection("telegram_link_codes").doc(code);
  const snap = await ref.get();
  if (!snap.exists) {
    return null;
  }

  const data = snap.data() as { userId: string; expiresAt: Timestamp };
  await ref.delete();

  if (data.expiresAt.toMillis() < Date.now()) {
    return null;
  }
  return data.userId;
}

export async function attachFirebaseUid(userId: string, firebaseUid: string): Promise<void> {
  await db().collection("users").doc(userId).update({ firebaseUid });
}