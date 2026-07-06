import { onRequest } from "firebase-functions/v2/https";
import { defineSecret } from "firebase-functions/params";
import { logger } from "firebase-functions";
import { webhookCallback } from "grammy";
import { createBot } from "./bot";
import { isValidSecretToken } from "./secretToken";

export { linkTelegramAccount } from "./linkAccount";

const telegramBotToken = defineSecret("TELEGRAM_BOT_TOKEN");
const telegramWebhookSecret = defineSecret("TELEGRAM_WEBHOOK_SECRET");
const anthropicApiKey = defineSecret("ANTHROPIC_API_KEY");

export const telegramWebhook = onRequest(
  { secrets: [telegramBotToken, telegramWebhookSecret, anthropicApiKey] },
  async (req, res) => {
    if (!isValidSecretToken(req.header("X-Telegram-Bot-Api-Secret-Token"), telegramWebhookSecret.value())) {
      res.status(401).send("Unauthorized");
      return;
    }

    const bot = createBot(telegramBotToken.value(), anthropicApiKey.value());
    const handler = webhookCallback(bot, "express");

    try {
      await handler(req, res);
    } catch (error) {
      logger.error("telegramWebhook handler failed", error);
      if (!res.headersSent) {
        res.status(200).send("ok");
      }
    }
  }
);