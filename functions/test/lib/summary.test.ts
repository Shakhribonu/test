import { Timestamp } from "firebase-admin/firestore";
import { summarize, formatSummary } from "../../src/lib/summary";
import type { Transaction } from "../../src/lib/types";

function tx(overrides: Partial<Transaction>): Transaction {
  return {
    id: "id",
    userId: "user1",
    amount: -500,
    currency: "USD",
    category: "food",
    description: "",
    source: "telegram_command",
    date: Timestamp.now(),
    createdAt: Timestamp.now(),
    ...overrides,
  };
}

describe("summarize", () => {
  it("returns an empty array for no transactions", () => {
    expect(summarize([])).toEqual([]);
  });

  it("sums amounts and counts within a single currency", () => {
    const result = summarize([tx({ amount: -500 }), tx({ amount: 200000, currency: "USD" })]);
    expect(result).toEqual([{ currency: "USD", total: 199500, count: 2 }]);
  });

  it("groups totals separately per currency", () => {
    const result = summarize([
      tx({ amount: -500, currency: "USD" }),
      tx({ amount: -170000, currency: "UZS" }),
    ]);
    expect(result).toEqual(
      expect.arrayContaining([
        { currency: "USD", total: -500, count: 1 },
        { currency: "UZS", total: -170000, count: 1 },
      ])
    );
  });
});

describe("formatSummary", () => {
  it("reports no transactions when the list is empty", () => {
    expect(formatSummary("Today", [])).toBe("Today: no transactions.");
  });

  it("formats a single currency total", () => {
    expect(formatSummary("Balance", [{ currency: "USD", total: -500, count: 1 }])).toBe(
      "Balance: -5.00 USD (1 transaction)"
    );
  });

  it("formats multiple currencies and pluralizes transaction count", () => {
    const message = formatSummary("Balance", [
      { currency: "USD", total: 199500, count: 2 },
      { currency: "UZS", total: -170000, count: 1 },
    ]);
    expect(message).toBe("Balance: +1995.00 USD (2 transactions), -1700.00 UZS (1 transaction)");
  });
});
