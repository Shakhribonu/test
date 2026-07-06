import { normalizeCategory, type Category } from "./categories";

export type ParseAddResult =
  | { ok: true; amount: number; category: Category; description: string }
  | { ok: false; reason: "usage" | "invalid_category" };

export function parseAddCommand(args: string): ParseAddResult {
  const tokens = args.trim().split(/\s+/).filter(Boolean);
  if (tokens.length < 2) {
    return { ok: false, reason: "usage" };
  }

  const [amountToken, categoryToken, ...rest] = tokens;
  const isIncome = amountToken.startsWith("+");
  const numeric = Math.abs(parseFloat(amountToken));
  if (!Number.isFinite(numeric) || numeric <= 0) {
    return { ok: false, reason: "usage" };
  }

  const category = normalizeCategory(categoryToken);
  if (!category) {
    return { ok: false, reason: "invalid_category" };
  }

  const amount = Math.round(numeric * 100) * (isIncome ? 1 : -1);
  return { ok: true, amount, category, description: rest.join(" ") };
}
