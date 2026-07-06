import { Timestamp } from "firebase-admin/firestore";
import { formatConfirmation } from "../../src/lib/format";

describe("formatConfirmation", () => {
  it("formats an expense with a negative amount", () => {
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
    expect(message).toBe("✅ Logged: -$5.00 · Test · Today");
  });

  it("formats income with a positive amount", () => {
    const message = formatConfirmation({
      id: "abc",
      userId: "user1",
      amount: 200000,
      currency: "USD",
      category: "salary",
      description: "",
      source: "telegram_command",
      date: Timestamp.now(),
      createdAt: Timestamp.now(),
    });
    expect(message).toBe("✅ Logged: +$2000.00 · Salary · Today");
  });
});
