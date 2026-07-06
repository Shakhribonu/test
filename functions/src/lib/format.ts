import type { Transaction } from "./types";

function formatDateLabel(date: Transaction["date"]): string {
  const d = date.toDate();
  const now = new Date();
  const isToday =
    d.getUTCFullYear() === now.getUTCFullYear() &&
    d.getUTCMonth() === now.getUTCMonth() &&
    d.getUTCDate() === now.getUTCDate();
  if (isToday) {
    return "Today";
  }
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

function formatTransactionLine(transaction: Transaction): string {
  const isExpense = transaction.amount < 0;
  const absValue = Math.abs(transaction.amount) / 100;
  const sign = isExpense ? "-" : "+";
  const categoryLabel =
    transaction.category.charAt(0).toUpperCase() + transaction.category.slice(1);
  const dateLabel = formatDateLabel(transaction.date);
  return `${sign}${absValue.toFixed(2)} ${transaction.currency} · ${categoryLabel} · ${dateLabel}`;
}

export function formatConfirmation(transaction: Transaction): string {
  return `✅ Logged: ${formatTransactionLine(transaction)}`;
}

export function formatRemoval(transaction: Transaction): string {
  return `🗑 Removed: ${formatTransactionLine(transaction)}`;
}
