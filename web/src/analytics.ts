import type { Category } from "./categories";
import type { Transaction } from "./types";

export type Period = "month" | "3months" | "all" | "custom";

export interface DateRange {
  from: Date;
  to: Date;
}

export function periodStart(period: Period, now: Date): Date | null {
  if (period === "all" || period === "custom") {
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
  now: Date = new Date(),
  customRange: DateRange | null = null
): Transaction[] {
  if (period === "custom") {
    if (!customRange) {
      return [];
    }
    return transactions.filter((t) => {
      const d = t.date.toDate();
      return d >= customRange.from && d <= customRange.to;
    });
  }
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

export function sumExpensesByCategory(transactions: Transaction[]): Record<string, number> {
  const totals: Record<string, number> = {};
  for (const t of transactions) {
    if (t.amount >= 0) {
      continue;
    }
    totals[t.category] = (totals[t.category] ?? 0) + Math.abs(t.amount);
  }
  return totals;
}

export interface TrendBucket {
  key: string;
  label: string;
  income: number;
  expense: number;
}

type Granularity = "day" | "week" | "month";

function granularityForPeriod(period: Period, customRange: DateRange | null): Granularity {
  if (period === "month") return "day";
  if (period === "3months") return "week";
  if (period === "custom" && customRange) {
    const days = (customRange.to.getTime() - customRange.from.getTime()) / (1000 * 60 * 60 * 24);
    if (days <= 31) return "day";
    if (days <= 120) return "week";
    return "month";
  }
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

export function bucketTrend(
  transactions: Transaction[],
  period: Period,
  customRange: DateRange | null = null
): TrendBucket[] {
  const granularity = granularityForPeriod(period, customRange);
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

export interface CategoryComparison {
  category: string;
  thisMonth: number;
  lastMonth: number;
  deltaPct: number | null;
}

export interface MonthComparison {
  thisMonthTotal: number;
  lastMonthTotal: number;
  deltaPct: number | null;
  categories: CategoryComparison[];
}

function monthBounds(monthsAgo: number, now: Date): DateRange {
  const from = new Date(now);
  from.setUTCHours(0, 0, 0, 0);
  from.setUTCDate(1);
  from.setUTCMonth(from.getUTCMonth() - monthsAgo);
  const to = new Date(from);
  to.setUTCMonth(to.getUTCMonth() + 1);
  return { from, to };
}

export function monthOverMonthComparison(transactions: Transaction[], now: Date = new Date()): MonthComparison {
  const thisMonth = monthBounds(0, now);
  const lastMonth = monthBounds(1, now);

  const thisMonthTx = transactions.filter((t) => {
    const d = t.date.toDate();
    return d >= thisMonth.from && d < thisMonth.to;
  });
  const lastMonthTx = transactions.filter((t) => {
    const d = t.date.toDate();
    return d >= lastMonth.from && d < lastMonth.to;
  });

  const thisTotals = sumExpensesByCategory(thisMonthTx);
  const lastTotals = sumExpensesByCategory(lastMonthTx);

  const thisMonthTotal = Object.values(thisTotals).reduce((sum, v) => sum + v, 0);
  const lastMonthTotal = Object.values(lastTotals).reduce((sum, v) => sum + v, 0);

  const categoryNames = new Set([...Object.keys(thisTotals), ...Object.keys(lastTotals)]);
  const categories = [...categoryNames]
    .map((category) => {
      const thisAmount = thisTotals[category] ?? 0;
      const lastAmount = lastTotals[category] ?? 0;
      const deltaPct = lastAmount === 0 ? null : ((thisAmount - lastAmount) / lastAmount) * 100;
      return { category, thisMonth: thisAmount, lastMonth: lastAmount, deltaPct };
    })
    .sort((a, b) => Math.abs(b.thisMonth - b.lastMonth) - Math.abs(a.thisMonth - a.lastMonth));

  const deltaPct = lastMonthTotal === 0 ? null : ((thisMonthTotal - lastMonthTotal) / lastMonthTotal) * 100;

  return { thisMonthTotal, lastMonthTotal, deltaPct, categories };
}
