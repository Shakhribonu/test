import { Timestamp } from "firebase-admin/firestore";
import type { Category } from "./categories";
import type { ParsedTransaction } from "./parseTransaction";

const SIGN_AMOUNT_RE = /(➖|➕)\s*([\d.,]+)\s*([A-Za-z]{3})?/;
const TIME_RE = /🕓\s*(\d{1,2}):(\d{2})\s+(\d{1,2})\.(\d{1,2})\.(\d{4})/;
const LOCATION_RE = /📍\s*(.+)/;

const CATEGORY_KEYWORDS: Array<[Category, string[]]> = [
  ["transport", ["TRANSPORT", "TAKSI", "YOL"]],
  ["food", ["MARKET", "OZIQ", "RESTORAN", "CAFE"]],
  ["shopping", ["DO'KON", "DOKON", "SAVDO", "SHOP"]],
  ["bills", ["KOMMUNAL", "INTERNET", "MOBIL"]],
  ["entertainment", ["KINO", "O'YIN", "OYIN"]],
  ["health", ["DORIXONA", "KLINIKA"]],
  ["transfer", ["O'TKAZMA", "OTKAZMA", "P2P"]],
];

function guessCategory(locationText: string): Category {
  const upper = locationText.toUpperCase();
  for (const [category, keywords] of CATEGORY_KEYWORDS) {
    if (keywords.some((keyword) => upper.includes(keyword))) {
      return category;
    }
  }
  return "other";
}

function parseAmount(raw: string): number {
  const normalized = raw.replace(/\./g, "").replace(",", ".");
  return Number.parseFloat(normalized);
}

export function parseBankSms(text: string, defaultCurrency: string): ParsedTransaction | null {
  const signMatch = text.match(SIGN_AMOUNT_RE);
  const timeMatch = text.match(TIME_RE);
  if (!signMatch || !timeMatch) {
    return null;
  }

  const [, sign, rawAmount, currencyCode] = signMatch;
  const amountValue = parseAmount(rawAmount);
  if (!Number.isFinite(amountValue) || amountValue <= 0) {
    return null;
  }

  const [, hourStr, minuteStr, dayStr, monthStr, yearStr] = timeMatch;
  const date = new Date(
    Date.UTC(Number(yearStr), Number(monthStr) - 1, Number(dayStr), Number(hourStr), Number(minuteStr))
  );
  if (Number.isNaN(date.getTime())) {
    return null;
  }

  const locationMatch = text.match(LOCATION_RE);
  const description = locationMatch ? locationMatch[1].trim() : "Bank transaction";
  const category = guessCategory(description);
  const isExpense = sign === "➖";
  const amount = Math.round(amountValue * 100) * (isExpense ? -1 : 1);

  return {
    amount,
    currency: (currencyCode ?? defaultCurrency).toUpperCase(),
    category,
    description,
    date: Timestamp.fromDate(date),
  };
}
