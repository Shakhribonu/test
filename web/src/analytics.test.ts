import { Timestamp } from "firebase/firestore";
import { describe, expect, it } from "vitest";
import { bucketTrend, categoryColorVar, filterByPeriod, groupExpensesByCategory } from "./analytics";
import type { Transaction } from "./types";

function tx(overrides: Partial<Transaction>): Transaction {
  return {
    id: "id",
    userId: "user",
    amount: -1000,
    currency: "USD",
    category: "food",
    description: "",
    source: "telegram_command",
    date: Timestamp.fromDate(new Date("2026-07-01T00:00:00Z")),
    createdAt: Timestamp.fromDate(new Date("2026-07-01T00:00:00Z")),
    ...overrides,
  };
}

describe("filterByPeriod", () => {
  const now = new Date("2026-07-15T00:00:00Z");

  it("keeps only this month's transactions for 'month'", () => {
    const transactions = [
      tx({ id: "a", date: Timestamp.fromDate(new Date("2026-07-01T00:00:00Z")) }),
      tx({ id: "b", date: Timestamp.fromDate(new Date("2026-06-30T00:00:00Z")) }),
    ];
    expect(filterByPeriod(transactions, "month", now).map((t) => t.id)).toEqual(["a"]);
  });

  it("keeps the trailing 3 months for '3months'", () => {
    const transactions = [
      tx({ id: "a", date: Timestamp.fromDate(new Date("2026-05-01T00:00:00Z")) }),
      tx({ id: "b", date: Timestamp.fromDate(new Date("2026-04-30T00:00:00Z")) }),
    ];
    expect(filterByPeriod(transactions, "3months", now).map((t) => t.id)).toEqual(["a"]);
  });

  it("returns everything for 'all'", () => {
    const transactions = [
      tx({ id: "a" }),
      tx({ id: "b", date: Timestamp.fromDate(new Date("2020-01-01T00:00:00Z")) }),
    ];
    expect(filterByPeriod(transactions, "all", now)).toHaveLength(2);
  });
});

describe("groupExpensesByCategory", () => {
  it("sums expenses per category and excludes income", () => {
    const transactions = [
      tx({ category: "food", amount: -500 }),
      tx({ category: "food", amount: -300 }),
      tx({ category: "transport", amount: -200 }),
      tx({ category: "salary", amount: 200000 }),
    ];
    expect(groupExpensesByCategory(transactions)).toEqual([
      { category: "food", amount: 800 },
      { category: "transport", amount: 200 },
    ]);
  });

  it("collapses categories beyond maxSlices into 'other'", () => {
    const transactions = [
      tx({ category: "food", amount: -500 }),
      tx({ category: "transport", amount: -400 }),
      tx({ category: "bills", amount: -300 }),
      tx({ category: "health", amount: -200 }),
      tx({ category: "entertainment", amount: -100 }),
      tx({ category: "shopping", amount: -50 }),
    ];
    expect(groupExpensesByCategory(transactions, 3)).toEqual([
      { category: "food", amount: 500 },
      { category: "transport", amount: 400 },
      { category: "other", amount: 650 },
    ]);
  });

  it("merges overflow into an existing 'other' category instead of duplicating it", () => {
    const transactions = [
      tx({ category: "food", amount: -500 }),
      tx({ category: "other", amount: -400 }),
      tx({ category: "bills", amount: -300 }),
      tx({ category: "health", amount: -200 }),
    ];
    expect(groupExpensesByCategory(transactions, 3)).toEqual([
      { category: "food", amount: 500 },
      { category: "other", amount: 900 },
    ]);
  });
});

describe("bucketTrend", () => {
  it("buckets by day for the 'month' period", () => {
    const transactions = [
      tx({ amount: -100, date: Timestamp.fromDate(new Date("2026-07-01T08:00:00Z")) }),
      tx({ amount: 500, date: Timestamp.fromDate(new Date("2026-07-01T20:00:00Z")) }),
      tx({ amount: -200, date: Timestamp.fromDate(new Date("2026-07-02T08:00:00Z")) }),
    ];
    expect(bucketTrend(transactions, "month")).toEqual([
      { key: "2026-07-01", label: "Jul 1", income: 500, expense: 100 },
      { key: "2026-07-02", label: "Jul 2", income: 0, expense: 200 },
    ]);
  });

  it("buckets by month for the 'all' period", () => {
    const transactions = [
      tx({ amount: -100, date: Timestamp.fromDate(new Date("2026-05-15T00:00:00Z")) }),
      tx({ amount: -50, date: Timestamp.fromDate(new Date("2026-07-01T00:00:00Z")) }),
    ];
    expect(bucketTrend(transactions, "all")).toEqual([
      { key: "2026-05", label: "May 2026", income: 0, expense: 100 },
      { key: "2026-07", label: "Jul 2026", income: 0, expense: 50 },
    ]);
  });

  it("buckets by week (ISO Monday-start, UTC) for the '3months' period", () => {
    const transactions = [
      tx({ amount: -100, date: Timestamp.fromDate(new Date("2026-07-06T08:00:00Z")) }), // Monday
      tx({ amount: 500, date: Timestamp.fromDate(new Date("2026-07-12T20:00:00Z")) }), // Sunday (same week)
      tx({ amount: -200, date: Timestamp.fromDate(new Date("2026-07-13T08:00:00Z")) }), // Monday (next week)
    ];
    expect(bucketTrend(transactions, "3months")).toEqual([
      { key: "2026-07-06", label: "Jul 6", income: 500, expense: 100 },
      { key: "2026-07-13", label: "Jul 13", income: 0, expense: 200 },
    ]);
  });
});

describe("categoryColorVar", () => {
  it("returns the CSS var name for a known category", () => {
    expect(categoryColorVar("food")).toBe("--chart-food");
    expect(categoryColorVar("transport")).toBe("--chart-transport");
  });

  it("falls back to '--chart-other' for unknown/garbage category strings", () => {
    expect(categoryColorVar("unknown")).toBe("--chart-other");
    expect(categoryColorVar("garbage")).toBe("--chart-other");
    expect(categoryColorVar("")).toBe("--chart-other");
  });
});
