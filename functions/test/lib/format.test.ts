import { Timestamp } from "firebase-admin/firestore";
import { formatConfirmation, formatRemoval } from "../../src/lib/format";

describe("formatConfirmation", () => {
  it("formats an expense with a negative amount for today", () => {
    const message = formatConfirmation({
      id: "abc",
      userId: "user1",
      amount: -500,
      currency: "USD",
      category: "test",
      description: "milestone 1 test transaction",
      source: "telegram_command",
      date: Timestamp.now(),
      createdAt: Timestamp.now(),
    });
    expect(message).toBe("✅ Logged: -5.00 USD · Test · Today");
  });

  it("formats income with a positive amount and a non-USD currency", () => {
    const message = formatConfirmation({
      id: "abc",
      userId: "user1",
      amount: 200000,
      currency: "UZS",
      category: "salary",
      description: "",
      source: "telegram_command",
      date: Timestamp.now(),
      createdAt: Timestamp.now(),
    });
    expect(message).toBe("✅ Logged: +2000.00 UZS · Salary · Today");
  });

  it("formats a non-today date instead of Today", () => {
    const pastDate = Timestamp.fromDate(new Date(Date.UTC(2020, 0, 15)));
    const message = formatConfirmation({
      id: "abc",
      userId: "user1",
      amount: -100,
      currency: "USD",
      category: "food",
      description: "",
      source: "telegram_freetext",
      date: pastDate,
      createdAt: Timestamp.now(),
    });
    expect(message).toBe("✅ Logged: -1.00 USD · Food · Jan 15");
  });
});

describe("formatRemoval", () => {
  it("formats a removed transaction with the removal emoji", () => {
    const message = formatRemoval({
      id: "abc",
      userId: "user1",
      amount: -500,
      currency: "USD",
      category: "food",
      description: "coffee",
      source: "telegram_command",
      date: Timestamp.now(),
      createdAt: Timestamp.now(),
    });
    expect(message).toBe("🗑 Removed: -5.00 USD · Food · Today");
  });
});
