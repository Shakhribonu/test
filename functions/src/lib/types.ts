import { Timestamp } from "firebase-admin/firestore";

export interface User {
  id: string;
  telegramId: string;
  currency: string;
  createdAt: Timestamp;
  firebaseUid?: string;
}

export type TransactionSource = "telegram_command" | "telegram_freetext";

export interface Transaction {
  id: string;
  userId: string;
  amount: number;
  currency: string;
  category: string;
  description: string;
  source: TransactionSource;
  date: Timestamp;
  createdAt: Timestamp;
}

export interface CreateTransactionInput {
  userId: string;
  amount: number;
  currency: string;
  category: string;
  description: string;
  source: TransactionSource;
  date: Timestamp;
}
