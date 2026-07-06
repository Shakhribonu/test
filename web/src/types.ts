import type { Timestamp } from "firebase/firestore";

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