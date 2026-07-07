import { Timestamp } from "firebase-admin/firestore";
import { parseBankSms } from "../../src/lib/parseBankSms";

const SAMPLE = [
  "💸 To'lov",
  "➖ 1.700,00 UZS",
  "📍 TRANSPORT TOLOV>TOS",
  "💳 HUMOCARD *5958",
  "🕓 10:28 05.07.2026",
  "💰 3.196.885,92 UZS",
].join("\n");

describe("parseBankSms", () => {
  it("parses the Humo/Uzcard expense notification format", () => {
    const result = parseBankSms(SAMPLE, "USD");

    expect(result).toEqual({
      amount: -170000,
      currency: "UZS",
      category: "transport",
      description: "TRANSPORT TOLOV>TOS",
      date: Timestamp.fromDate(new Date(Date.UTC(2026, 6, 5, 10, 28))),
    });
  });

  it("parses an income notification (➕) as a positive amount", () => {
    const income = SAMPLE.replace("➖", "➕").replace("TRANSPORT TOLOV>TOS", "OYLIK MAOSH");
    const result = parseBankSms(income, "USD");

    expect(result?.amount).toBe(170000);
    expect(result?.category).toBe("other");
  });

  it("returns null when the timestamp line is missing", () => {
    const noTime = SAMPLE.split("\n")
      .filter((line) => !line.startsWith("🕓"))
      .join("\n");

    expect(parseBankSms(noTime, "USD")).toBeNull();
  });

  it("returns null for plain free text", () => {
    expect(parseBankSms("coffee 5 dollars", "USD")).toBeNull();
  });

  it("falls back to the default currency when no currency code is present", () => {
    const noCurrency = SAMPLE.replace(" UZS", "");
    const result = parseBankSms(noCurrency, "EUR");

    expect(result?.currency).toBe("EUR");
  });
});
