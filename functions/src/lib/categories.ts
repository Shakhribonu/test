export const CATEGORIES = [
  "food",
  "transport",
  "shopping",
  "bills",
  "entertainment",
  "health",
  "salary",
  "transfer",
  "other",
] as const;

export type Category = (typeof CATEGORIES)[number];

export function normalizeCategory(value: string): Category | null {
  const lower = value.toLowerCase();
  return (CATEGORIES as readonly string[]).includes(lower) ? (lower as Category) : null;
}