import { Bot, type BotConfig, Context } from "grammy";
import { Timestamp } from "firebase-admin/firestore";
import { logger } from "firebase-functions";
import {
  findUserByTelegramId,
  getOrCreateUser,
  createTransaction,
  listTransactions,
  deleteLatestTransaction,
  createLinkCode,
} from "./lib/firestore";
import { formatConfirmation, formatRemoval } from "./lib/format";
import { parseAddCommand } from "./lib/parseAddCommand";
import { CATEGORIES } from "./lib/categories";
import { parseBankSms } from "./lib/parseBankSms";
import { parseTransaction } from "./lib/parseTransaction";
import { checkRateLimit } from "./lib/rateLimit";
import { startOfTodayUTC, startOfWeekUTC, startOfMonthUTC } from "./lib/dateRanges";
import { summarize, formatSummary } from "./lib/summary";

const HELP_TEXT = [
  "/start - create your account",
  "/add <amount> <category> [note] - log a transaction (+ for income)",
  "/undo - remove your most recent transaction",
  "/link - get a code to link your web dashboard account",
  "/balance - show your all-time balance",
  "/today - show today's transactions",
  "/week - show this week's transactions",
  "/month - show this month's transactions",
  "/categories - list valid categories",
  "/help - show this message",
].join("\n");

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

  bot.command("undo", async (ctx) => {
    const telegramId = String(ctx.from?.id);
    const user = await findUserByTelegramId(telegramId);
    if (!user) {
      await ctx.reply("Please run /start first.");
      return;
    }
    const removed = await deleteLatestTransaction(user.id);
    if (!removed) {
      await ctx.reply("No transactions to undo.");
      return;
    }
    await ctx.reply(formatRemoval(removed));
  });

  bot.command("link", async (ctx) => {
    const telegramId = String(ctx.from?.id);
    const user = await findUserByTelegramId(telegramId);
    if (!user) {
      await ctx.reply("Please run /start first.");
      return;
    }
    const code = await createLinkCode(user.id);
    await ctx.reply(
      `Your linking code is ${code}. Enter it in the web dashboard within 15 minutes to link your account.`
    );
  });

  bot.command("balance", async (ctx) => {
    const telegramId = String(ctx.from?.id);
    const user = await findUserByTelegramId(telegramId);
    if (!user) {
      await ctx.reply("Please run /start first.");
      return;
    }
    const transactions = await listTransactions(user.id);
    await ctx.reply(formatSummary("Balance", summarize(transactions)));
  });

  bot.command("today", async (ctx) => {
    const telegramId = String(ctx.from?.id);
    const user = await findUserByTelegramId(telegramId);
    if (!user) {
      await ctx.reply("Please run /start first.");
      return;
    }
    const transactions = await listTransactions(user.id, startOfTodayUTC());
    await ctx.reply(formatSummary("Today", summarize(transactions)));
  });

  bot.command("week", async (ctx) => {
    const telegramId = String(ctx.from?.id);
    const user = await findUserByTelegramId(telegramId);
    if (!user) {
      await ctx.reply("Please run /start first.");
      return;
    }
    const transactions = await listTransactions(user.id, startOfWeekUTC());
    await ctx.reply(formatSummary("This week", summarize(transactions)));
  });

  bot.command("month", async (ctx) => {
    const telegramId = String(ctx.from?.id);
    const user = await findUserByTelegramId(telegramId);
    if (!user) {
      await ctx.reply("Please run /start first.");
      return;
    }
    const transactions = await listTransactions(user.id, startOfMonthUTC());
    await ctx.reply(formatSummary("This month", summarize(transactions)));
  });

  bot.command("categories", async (ctx) => {
    await ctx.reply(`Categories: ${CATEGORIES.join(", ")}`);
  });

  bot.command("help", async (ctx) => {
    await ctx.reply(HELP_TEXT);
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

    const parsed = parseBankSms(text, user.currency) ?? (await parseTransaction(anthropicApiKey, text, user.currency));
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