import Anthropic from "@anthropic-ai/sdk";
import { Timestamp } from "firebase-admin/firestore";
import { logger } from "firebase-functions";
import { CATEGORIES, normalizeCategory, type Category } from "./categories";

export interface ParsedTransaction {
  amount: number;
  currency: string;
  category: Category;
  description: string;
  date: Timestamp;
}

const RECORD_TRANSACTION_TOOL: Anthropic.Tool = {
  name: "record_transaction",
  description: "Record a financial transaction extracted from the user's message.",
  input_schema: {
    type: "object",
    properties: {
      amount: {
        type: "number",
        description: "The absolute transaction amount as a decimal number (not cents, no sign).",
      },
      currency: { type: "string", description: "ISO 4217 currency code, e.g. USD, UZS." },
      type: { type: "string", enum: ["expense", "income"] },
      category: { type: "string", enum: [...CATEGORIES] },
      description: {
        type: "string",
        description: "A short description of the transaction, e.g. merchant or note.",
      },
      date: { type: "string", description: "The transaction date in YYYY-MM-DD format." },
    },
    required: ["amount", "currency", "type", "category", "description", "date"],
  },
};

function buildSystemPrompt(defaultCurrency: string, today: string): string {
  return [
    "You extract structured financial transaction data from a Telegram message.",
    "The message may be casual free text (e.g. \"coffee 5 dollars\") or a forwarded bank/payment app notification in any language.",
    `If the message does not state a currency, default to ${defaultCurrency}.`,
    `If the message does not state a date, use today's date, ${today}.`,
    "Call record_transaction with the extracted fields.",
  ].join(" ");
}

export async function parseTransaction(
  apiKey: string,
  text: string,
  defaultCurrency: string
): Promise<ParsedTransaction | null> {
  const client = new Anthropic({ apiKey });
  const today = new Date().toISOString().slice(0, 10);

  let response;
  try {
    response = await client.messages.create({
      model: "claude-haiku-4-5",
      max_tokens: 512,
      system: buildSystemPrompt(defaultCurrency, today),
      tools: [RECORD_TRANSACTION_TOOL],
      tool_choice: { type: "tool", name: "record_transaction" },
      messages: [{ role: "user", content: text }],
    });
  } catch (error) {
    logger.error("parseTransaction: Anthropic request failed", error);
    return null;
  }

  const toolUse = response.content.find(
    (block): block is Anthropic.ToolUseBlock => block.type === "tool_use"
  );
  if (!toolUse) {
    return null;
  }

  const input = toolUse.input as Record<string, unknown>;
  const rawAmount = input.amount;
  const currency = input.currency;
  const type = input.type;
  const category = typeof input.category === "string" ? normalizeCategory(input.category) : null;
  const description = input.description;
  const dateStr = input.date;

  if (
    typeof rawAmount !== "number" ||
    !Number.isFinite(rawAmount) ||
    rawAmount <= 0 ||
    typeof currency !== "string" ||
    currency.length === 0 ||
    (type !== "expense" && type !== "income") ||
    category === null ||
    typeof description !== "string" ||
    typeof dateStr !== "string"
  ) {
    return null;
  }

  const parsedDate = new Date(dateStr);
  if (Number.isNaN(parsedDate.getTime())) {
    return null;
  }

  const amount = Math.round(rawAmount * 100) * (type === "expense" ? -1 : 1);

  return {
    amount,
    currency: currency.toUpperCase(),
    category,
    description,
    date: Timestamp.fromDate(parsedDate),
  };
}
