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

export const CATEGORY_ICONS: Record<Category, string> = {
  food: "🍔",
  transport: "🚗",
  shopping: "🛍️",
  bills: "🧾",
  entertainment: "🎬",
  health: "💊",
  salary: "💰",
  transfer: "🔁",
  other: "🔘",
};

export function categoryIcon(category: string): string {
  return CATEGORY_ICONS[category as Category] ?? CATEGORY_ICONS.other;
}
