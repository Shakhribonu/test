import { getApps, initializeApp } from "firebase-admin/app";
import { getFirestore, Timestamp, type Firestore } from "firebase-admin/firestore";
import type { User, Transaction, CreateTransactionInput } from "./types";

function db(): Firestore {
  if (getApps().length === 0) {
    initializeApp();
  }
  return getFirestore();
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