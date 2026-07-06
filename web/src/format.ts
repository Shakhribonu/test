import type { Transaction } from "./types";

export function formatAmount(transaction: Pick<Transaction, "amount" | "currency">): string {
  const isExpense = transaction.amount < 0;
  const absValue = Math.abs(transaction.amount) / 100;
  const sign = isExpense ? "-" : "+";
  return `${sign}${absValue.toFixed(2)} ${transaction.currency}`;
}

export function formatDate(timestamp: Transaction["date"]): string {
  return timestamp.toDate().toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

export function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}
