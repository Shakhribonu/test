import type { Transaction } from "./types";

export function formatConfirmation(transaction: Transaction): string {
  const isExpense = transaction.amount < 0;
  const absValue = Math.abs(transaction.amount) / 100;
  const sign = isExpense ? "-" : "+";
  const categoryLabel =
    transaction.category.charAt(0).toUpperCase() + transaction.category.slice(1);
  return `✅ Logged: ${sign}$${absValue.toFixed(2)} · ${categoryLabel} · Today`;
}
