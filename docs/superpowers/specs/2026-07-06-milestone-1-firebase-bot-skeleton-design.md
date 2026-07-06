# Milestone 1: Firebase Project Setup + Telegram Bot Webhook Skeleton

## Context

This is the first build slice of the AI-Powered Personal Finance Tracker (see project prompt). The full project spans a Telegram bot, a Vue 3 web dashboard, and a Firebase backend that will later migrate to Go + PostgreSQL. That scope is too large for a single design/plan cycle, so it's decomposed into milestones per the project prompt's §8 build order. This spec covers only **Milestone 1**: prove the Firestore schema and Telegram bot webhook work end-to-end with a hardcoded test transaction. No LLM parsing, no `/add` command parsing, and no frontend work happens in this milestone.

## Decisions Carried Into This Slice

From the project prompt's "Open Decisions" (§9), resolved during brainstorming:

- **Command syntax**: positional — `/add <amount> <category> [note]` (implemented in a later milestone; noted here for consistency).
- **Free-text LLM provider**: Claude (Anthropic API), via a cheap/fast model (e.g. Haiku). Implemented in a later milestone.
- **Bot edit scope**: bot supports `/undo` (last transaction) only; full edit/delete lives on the web dashboard. Implemented in a later milestone.
- **Currency**: single currency per user, set once at signup, no live conversion. Relevant now insofar as the `users` schema includes a `currency` field.

## Scope & Structure

- Single Firebase project (no separate staging project for now).
- Cloud Functions in `functions/`, Node.js + TypeScript, Firebase Functions v2.
- One HTTPS endpoint, `telegramWebhook`, receives Telegram Bot API updates.
- Bot command handling uses `grammy` (TypeScript-native, designed for webhook/serverless deployment) rather than parsing raw Telegram updates by hand — this scales cleanly into Milestone 3's `/add` parsing and Milestone 4's free-text flow.
- Business logic (user upsert, transaction insert) is written as plain functions, independent of the HTTP/webhook glue and the `grammy` context object. This keeps the logic testable in isolation and minimizes rework when the backend is later rewritten in Go (Milestone 10).

## Data Model (Milestone 1 subset)

Only the collections needed to prove the pipeline. `categories` and `telegram_link_codes` are deferred to the milestones that actually need them.

**`users/{uid}`**
- `telegramId` (string)
- `currency` (string, default `"USD"`)
- `createdAt` (timestamp)

`uid` is generated on first `/start` from the caller's `telegramId`. Top-level collection (not a subcollection), per the project prompt's guidance to ease the future Postgres migration.

**`transactions/{id}`**
- `userId` (string, FK → `users.id`)
- `amount` (integer, smallest currency unit i.e. cents; negative = expense, positive = income)
- `currency` (string)
- `category` (string — plain string in Phase 1, not yet a FK to a `categories` collection)
- `description` (string)
- `source` (string literal `"telegram_command"` for this milestone)
- `date` (timestamp — the transaction date, not necessarily `createdAt`)
- `createdAt` (timestamp)

## Bot Flow

- **`/start`** — upserts the user doc: looks up `users` by `telegramId`; if found, no-op (idempotent, replies with a welcome-back message); if not found, creates a new `users/{uid}` doc with `currency: "USD"`.
- **`/testtx`** — temporary, Milestone-1-only command. Inserts one hardcoded transaction for the calling user (e.g. amount `-500`, category `"test"`, description `"milestone 1 test transaction"`, date/createdAt = now). Replies with a confirmation in the project's standard format, e.g. `✅ Logged: -$5.00 · Test · Today`. This command is deleted once real `/add` parsing lands in Milestone 3.

Both handlers resolve the calling user via `telegramId` from the Telegram update; `/testtx` requires the user to already exist (i.e. to have run `/start` first) and replies with an instruction to run `/start` first if not.

## Error Handling & Security

- Telegram's `secret_token` mechanism is used: the webhook is registered via `setWebhook` with a secret token, and every incoming request is checked for the matching `X-Telegram-Bot-Api-Secret-Token` header before any processing. Requests without a valid token are rejected (HTTP 401) without touching Firestore.
- `TELEGRAM_BOT_TOKEN` and the webhook secret are stored as Firebase Functions v2 secrets (`firebase functions:secrets:set`), never committed to source.
- The webhook handler is wrapped in a top-level try/catch. Errors are logged via the Firebase Functions logger (with enough context to debug: command, telegramId, error). The user receives a generic reply ("Something went wrong, please try again.") rather than a stack trace or silent failure.

## Testing

- **Manual, end-to-end**: deploy to the real Firebase project, point the Telegram bot's webhook at the deployed function URL via `setWebhook`. Send `/start` from a real Telegram client and confirm a `users` doc appears in the Firestore console with the right `telegramId`. Send `/testtx` and confirm a `transactions` doc appears with the expected fields, and that the bot's reply text matches the confirmation format.
- **Unit tests**: the extracted business-logic functions (`getOrCreateUser`, `createTransaction`) are tested directly against the Firestore emulator, independent of the `grammy`/HTTP layer, since they're plain functions.
- No automated test exists for the webhook HTTP layer itself in this milestone — its correctness is verified manually via the real Telegram integration, consistent with the decision to test against a real deployed project rather than a local tunnel.

## Out of Scope for This Milestone

- `/add`, `/undo`, `/balance`, `/today`, `/week`, `/month`, `/categories`, `/help` commands.
- Free-text LLM parsing.
- `categories` and `telegram_link_codes` collections.
- Any web dashboard or Firebase Auth work.
- Rate limiting (needed once LLM calls are introduced in Milestone 4, not needed for hardcoded-only writes in Milestone 1).
