import type { Transaction } from "./types";

export interface CurrencyTotal {
  currency: string;
  total: number;
  count: number;
}

export function summarize(transactions: Transaction[]): CurrencyTotal[] {
  const byCurrency = new Map<string, CurrencyTotal>();
  for (const t of transactions) {
    const entry = byCurrency.get(t.currency) ?? { currency: t.currency, total: 0, count: 0 };
    entry.total += t.amount;
    entry.count += 1;
    byCurrency.set(t.currency, entry);
  }
  return [...byCurrency.values()];
}

export function formatSummary(label: string, totals: CurrencyTotal[]): string {
  if (totals.length === 0) {
    return `${label}: no transactions.`;
  }
  const lines = totals.map((t) => {
    const sign = t.total < 0 ? "-" : "+";
    const value = (Math.abs(t.total) / 100).toFixed(2);
    const noun = t.count === 1 ? "transaction" : "transactions";
    return `${sign}${value} ${t.currency} (${t.count} ${noun})`;
  });
  return `${label}: ${lines.join(", ")}`;
}
