import { Bot, type BotConfig, Context } from "grammy";
import { Timestamp } from "firebase-admin/firestore";
import { logger } from "firebase-functions";
import { findUserByTelegramId, getOrCreateUser, createTransaction } from "./lib/firestore";
import { formatConfirmation } from "./lib/format";
import { parseAddCommand } from "./lib/parseAddCommand";
import { CATEGORIES } from "./lib/categories";
import { parseTransaction } from "./lib/parseTransaction";
import { checkRateLimit } from "./lib/rateLimit";

export function createBot(token: string, anthropicApiKey: string, config?: BotConfig<Context>): Bot {
  const bot = new Bot(token, config);

  bot.command("start", async (ctx) => {
    const telegramId = String(ctx.from?.id);
    const existing = await findUserByTelegramId(telegramId);
    if (existing) {
      await ctx.reply("Welcome back! Your account is already set up.");
      return;
    }
    await getOrCreateUser(telegramId);
    await ctx.reply("Welcome! Your account has been created.");
  });

  bot.command("add", async (ctx) => {
    const telegramId = String(ctx.from?.id);
    const user = await findUserByTelegramId(telegramId);
    if (!user) {
      await ctx.reply("Please run /start first.");
      return;
    }

    const parsed = parseAddCommand(ctx.match ? String(ctx.match) : "");
    if (!parsed.ok) {
      if (parsed.reason === "invalid_category") {
        await ctx.reply(`Unknown category. Choose one of: ${CATEGORIES.join(", ")}`);
      } else {
        await ctx.reply("Usage: /add <amount> <category> [note]");
      }
      return;
    }

    const transaction = await createTransaction({
      userId: user.id,
      amount: parsed.amount,
      currency: user.currency,
      category: parsed.category,
      description: parsed.description,
      source: "telegram_command",
      date: Timestamp.now(),
    });
    await ctx.reply(formatConfirmation(transaction));
  });

  bot.on("message:text", async (ctx) => {
    const text = ctx.message.text;
    if (text.startsWith("/")) {
      await ctx.reply("Unknown command.");
      return;
    }

    const telegramId = String(ctx.from?.id);
    const user = await findUserByTelegramId(telegramId);
    if (!user) {
      await ctx.reply("Please run /start first.");
      return;
    }

    const allowed = await checkRateLimit(user.id);
    if (!allowed) {
      await ctx.reply("Too many messages, please slow down.");
      return;
    }

    const parsed = await parseTransaction(anthropicApiKey, text, user.currency);
    if (!parsed) {
      await ctx.reply("Couldn't understand that. Try /add <amount> <category> [note] instead.");
      return;
    }

    const transaction = await createTransaction({
      userId: user.id,
      amount: parsed.amount,
      currency: parsed.currency,
      category: parsed.category,
      description: parsed.description,
      source: "telegram_freetext",
      date: parsed.date,
    });
    await ctx.reply(formatConfirmation(transaction));
  });

  bot.catch((err) => {
    logger.error("Bot handler error", err.error);
    return err.ctx.reply("Something went wrong, please try again.");
  });

  return bot;
}