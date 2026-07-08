import type { Transaction } from "./types";

function formatMagnitude(value: number): string {
  return value % 1 === 0
    ? value.toLocaleString("en-US", { maximumFractionDigits: 0 })
    : value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function formatMoney(amountInSmallestUnit: number, currency: string): string {
  return `${formatMagnitude(Math.abs(amountInSmallestUnit) / 100)} ${currency}`;
}

export function formatAmount(transaction: Pick<Transaction, "amount" | "currency">): string {
  const sign = transaction.amount < 0 ? "-" : "+";
  return `${sign}${formatMoney(transaction.amount, transaction.currency)}`;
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
