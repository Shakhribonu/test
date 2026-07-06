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
