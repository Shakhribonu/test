import type { Category } from "./categories";
import type { Transaction } from "./types";

export type Period = "month" | "3months" | "all";

export function periodStart(period: Period, now: Date): Date | null {
  if (period === "all") {
    return null;
  }
  const start = new Date(now);
  start.setUTCHours(0, 0, 0, 0);
  start.setUTCDate(1);
  if (period === "3months") {
    start.setUTCMonth(start.getUTCMonth() - 2);
  }
  return start;
}

export function filterByPeriod(
  transactions: Transaction[],
  period: Period,
  now: Date = new Date()
): Transaction[] {
  const start = periodStart(period, now);
  if (!start) {
    return transactions;
  }
  return transactions.filter((t) => t.date.toDate() >= start);
}

export interface CategoryTotal {
  category: string;
  amount: number;
}

export function groupExpensesByCategory(transactions: Transaction[], maxSlices = 5): CategoryTotal[] {
  const totals = new Map<string, number>();
  for (const t of transactions) {
    if (t.amount >= 0) {
      continue;
    }
    totals.set(t.category, (totals.get(t.category) ?? 0) + Math.abs(t.amount));
  }

  const sorted = [...totals.entries()]
    .map(([category, amount]) => ({ category, amount }))
    .sort((a, b) => b.amount - a.amount);

  if (sorted.length <= maxSlices) {
    return sorted;
  }

  const top = sorted.slice(0, maxSlices - 1);
  const overflowTotal = sorted.slice(maxSlices - 1).reduce((sum, c) => sum + c.amount, 0);
  const existingOther = top.find((c) => c.category === "other");
  if (existingOther) {
    existingOther.amount += overflowTotal;
    return top;
  }
  return [...top, { category: "other", amount: overflowTotal }];
}

export interface TrendBucket {
  key: string;
  label: string;
  income: number;
  expense: number;
}

type Granularity = "day" | "week" | "month";

function granularityForPeriod(period: Period): Granularity {
  if (period === "month") return "day";
  if (period === "3months") return "week";
  return "month";
}

function bucketKey(date: Date, granularity: Granularity): string {
  if (granularity === "day") {
    return date.toISOString().slice(0, 10);
  }
  if (granularity === "month") {
    return date.toISOString().slice(0, 7);
  }
  const weekStart = new Date(date);
  const isoDay = (weekStart.getUTCDay() + 6) % 7;
  weekStart.setUTCDate(weekStart.getUTCDate() - isoDay);
  return weekStart.toISOString().slice(0, 10);
}

function bucketLabel(key: string, granularity: Granularity): string {
  if (granularity === "month") {
    const [year, month] = key.split("-").map(Number);
    return new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString("en-US", {
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    });
  }
  return new Date(`${key}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

export function bucketTrend(transactions: Transaction[], period: Period): TrendBucket[] {
  const granularity = granularityForPeriod(period);
  const buckets = new Map<string, { income: number; expense: number }>();

  for (const t of transactions) {
    const key = bucketKey(t.date.toDate(), granularity);
    const bucket = buckets.get(key) ?? { income: 0, expense: 0 };
    if (t.amount >= 0) {
      bucket.income += t.amount;
    } else {
      bucket.expense += Math.abs(t.amount);
    }
    buckets.set(key, bucket);
  }

  return [...buckets.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([key, totals]) => ({ key, label: bucketLabel(key, granularity), ...totals }));
}

const CATEGORY_COLOR_VARS: Record<Category, string> = {
  food: "--chart-food",
  transport: "--chart-transport",
  shopping: "--chart-shopping",
  bills: "--chart-bills",
  entertainment: "--chart-entertainment",
  health: "--chart-health",
  salary: "--chart-salary",
  transfer: "--chart-transfer",
  other: "--chart-other",
};

export function categoryColorVar(category: string): string {
  return CATEGORY_COLOR_VARS[category as Category] ?? CATEGORY_COLOR_VARS.other;
}
