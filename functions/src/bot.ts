import { Bot, type BotConfig, Context } from "grammy";
import { Timestamp } from "firebase-admin/firestore";
import { logger } from "firebase-functions";
import { findUserByTelegramId, getOrCreateUser, createTransaction } from "./lib/firestore";
import { formatConfirmation } from "./lib/format";

export function createBot(token: string, config?: BotConfig<Context>): Bot {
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

  bot.command("testtx", async (ctx) => {
    const telegramId = String(ctx.from?.id);
    const user = await findUserByTelegramId(telegramId);
    if (!user) {
      await ctx.reply("Please run /start first.");
      return;
    }
    const transaction = await createTransaction({
      userId: user.id,
      amount: -500,
      currency: user.currency,
      category: "test",
      description: "milestone 1 test transaction",
      source: "telegram_command",
      date: Timestamp.now(),
    });
    await ctx.reply(formatConfirmation(transaction));
  });

  bot.catch((err) => {
    logger.error("Bot handler error", err.error);
    return err.ctx.reply("Something went wrong, please try again.");
  });

  return bot;
}