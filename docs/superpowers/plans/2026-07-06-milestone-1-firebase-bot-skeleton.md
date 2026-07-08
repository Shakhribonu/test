# Milestone 1: Firebase + Telegram Bot Webhook Skeleton Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Prove the Firestore schema and Telegram bot webhook work end-to-end (via a hardcoded test transaction) before any LLM parsing or frontend work exists.

**Architecture:** A single Firebase project with one Cloud Functions (v2) HTTPS endpoint, `telegramWebhook`, that receives Telegram Bot API updates and dispatches them through a `grammy` bot instance. Two commands are implemented: `/start` (creates/finds the calling user) and `/testtx` (inserts one hardcoded transaction for that user). All Firestore reads/writes go through plain, framework-independent functions in `src/lib/firestore.ts`, kept separate from the `grammy`/HTTP glue.

**Tech Stack:** Node.js 20, TypeScript, Firebase Functions v2, Firebase Admin SDK, Firestore (+ Firestore emulator for tests), `grammy` (Telegram bot framework), Jest + ts-jest, `node-mocks-http`, `firebase-tools`.

## Global Constraints

- Runtime: Node.js 20 + TypeScript, Firebase Functions v2 (per project spec tech stack).
- Bot framework: `grammy`.
- Firestore collections `users` and `transactions` are top-level (not subcollections), to ease the later Postgres migration (project spec §5).
- Monetary amounts are stored as integers in the smallest currency unit (cents); negative = expense, positive = income (project spec §7, §5).
- Every user has a single default currency, `"USD"`, set once when their user doc is created (brainstorm decision — no live currency conversion in this milestone).
- Secrets (`TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`) are read via Firebase Functions v2 `defineSecret`, never hardcoded or committed (project spec §7).
- Every webhook request is verified via the `X-Telegram-Bot-Api-Secret-Token` header before any Firestore access occurs.
- Firestore business logic (`getOrCreateUser`, `findUserByTelegramId`, `createTransaction`) is implemented as plain functions independent of `grammy`/HTTP, so the future Go rewrite (Milestone 10) only replaces the glue.
- `/testtx` is a temporary, Milestone-1-only command — it is deleted once real `/add` parsing lands in Milestone 3 (not part of this plan's scope; noted for context only).

---

### Task 1: Firebase Project & Functions Scaffolding

**Files:**
- Create: `firebase.json`
- Create: `.firebaserc`
- Create: `firestore.rules`
- Create: `firestore.indexes.json`
- Create: `package.json` (repo root)
- Create: `functions/package.json`
- Create: `functions/tsconfig.json`
- Create: `functions/jest.config.js`
- Create: `functions/.gitignore`
- Test: `functions/test/smoke.test.ts`

**Interfaces:**
- Consumes: nothing (first task).
- Produces: a working `npm test` command (run from the repo root) that starts the Firestore emulator and runs the `functions/` Jest suite — every later task's tests run via this same command. Also produces the `functions/` TypeScript + Jest toolchain that later tasks add source files into.

- [ ] **Step 1: Create the root Firebase config files**

`firebase.json`:

```json
{
  "functions": [
    {
      "source": "functions",
      "codebase": "default",
      "runtime": "nodejs20"
    }
  ],
  "firestore": {
    "rules": "firestore.rules",
    "indexes": "firestore.indexes.json"
  },
  "emulators": {
    "functions": { "port": 5001 },
    "firestore": { "port": 8080 },
    "ui": { "enabled": true }
  }
}
```

`.firebaserc` (replace the project id with your real one before deploying in Task 7 — this placeholder is fine for emulator-only testing in Tasks 1–6, since the Firestore emulator doesn't validate that the project actually exists):

```json
{
  "projects": {
    "default": "transactions-logger-dev"
  }
}
```

`firestore.rules` (all access goes through the Admin SDK in Cloud Functions in this milestone — no client SDK usage yet, so deny all direct client access):

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /{document=**} {
      allow read, write: if false;
    }
  }
}
```

`firestore.indexes.json`:

```json
{
  "indexes": [],
  "fieldOverrides": []
}
```

- [ ] **Step 2: Create the root package.json and install firebase-tools**

`package.json` (repo root):

```json
{
  "name": "transactions-logger",
  "private": true,
  "devDependencies": {
    "firebase-tools": "^13.0.0"
  },
  "scripts": {
    "test": "firebase emulators:exec --only firestore \"npm --prefix functions test\""
  }
}
```

Run: `npm install`
Expected: `firebase-tools` installed into root `node_modules/`, `package-lock.json` created.

- [ ] **Step 3: Scaffold the functions/ package**

Run, from the repo root:

```bash
mkdir -p functions/src/lib functions/test/lib
cd functions
npm init -y
npm install firebase-admin firebase-functions grammy
npm install --save-dev typescript jest ts-jest @types/jest @types/node node-mocks-http
cd ..
```

Then overwrite the generated `functions/package.json` with:

```json
{
  "name": "functions",
  "private": true,
  "engines": {
    "node": "20"
  },
  "main": "lib/index.js",
  "scripts": {
    "build": "tsc",
    "test": "jest"
  },
  "dependencies": {
    "firebase-admin": "^12.0.0",
    "firebase-functions": "^5.0.0",
    "grammy": "^1.24.0"
  },
  "devDependencies": {
    "typescript": "^5.4.0",
    "jest": "^29.7.0",
    "ts-jest": "^29.1.0",
    "@types/jest": "^29.5.0",
    "@types/node": "^20.0.0",
    "node-mocks-http": "^1.14.0"
  }
}
```

(Keep whatever exact versions `npm install` actually resolved if they differ slightly — the point is the dependency set, not exact pins.)

- [ ] **Step 4: Add TypeScript and Jest config**

`functions/tsconfig.json`:

```json
{
  "compilerOptions": {
    "module": "commonjs",
    "target": "ES2021",
    "outDir": "lib",
    "sourceMap": true,
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "resolveJsonModule": true,
    "types": ["node", "jest"]
  },
  "include": ["src", "test"]
}
```

`functions/jest.config.js`:

```js
module.exports = {
  preset: "ts-jest",
  
  
  testEnvironment: "node",
  rootDir: ".",
  testMatch: ["<rootDir>/test/**/*.test.ts"],
};


```

`functions/.gitignore`:

```
node_modules/
lib/
```

- [ ] **Step 5: Write the smoke test**

`functions/test/smoke.test.ts`:

```ts
import { getApps, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

describe("Firestore emulator smoke test", () => {
  it("writes and reads a document", async () => {
    if (getApps().length === 0) {
      initializeApp();
    }
    const db = getFirestore();
    const ref = db.collection("_smoke").doc("ping");
    await ref.set({ ok: true });
    const snap = await ref.get();
    expect(snap.data()).toEqual({ ok: true });
  });
});
```

- [ ] **Step 6: Run the test without the emulator to confirm it fails**

Run: `npm --prefix functions test`
Expected: FAIL — the test times out or errors trying to reach Firestore (no emulator running, no real credentials configured).

- [ ] **Step 7: Run the test via the emulator-wrapped script to confirm it passes**

Run (from repo root): `npm test`
Expected: PASS — 1 passed test. (First run will download the Firestore emulator JAR if not already cached; this is normal.)

- [ ] **Step 8: Commit**

```bash
git add firebase.json .firebaserc firestore.rules firestore.indexes.json package.json package-lock.json functions/package.json functions/package-lock.json functions/tsconfig.json functions/jest.config.js functions/.gitignore functions/test/smoke.test.ts
git commit -m "chore: scaffold Firebase project and functions test toolchain"
```

---

### Task 2: Firestore Data Access Layer

**Files:**
- Create: `functions/src/lib/types.ts`
- Create: `functions/src/lib/firestore.ts`
- Create: `functions/test/helpers/emulator.ts`
- Test: `functions/test/lib/firestore.test.ts`

**Interfaces:**
- Consumes: nothing beyond `firebase-admin` (installed in Task 1).
- Produces (used by Tasks 3, 5, 6):
  - `interface User { id: string; telegramId: string; currency: string; createdAt: Timestamp }`
  - `type TransactionSource = "telegram_command"`
  - `interface Transaction { id: string; userId: string; amount: number; currency: string; category: string; description: string; source: TransactionSource; date: Timestamp; createdAt: Timestamp }`
  - `interface CreateTransactionInput { userId: string; amount: number; currency: string; category: string; description: string; source: TransactionSource; date: Timestamp }`
  - `findUserByTelegramId(telegramId: string): Promise<User | null>`
  - `getOrCreateUser(telegramId: string): Promise<User>`
  - `createTransaction(input: CreateTransactionInput): Promise<Transaction>`
  - Test helper: `ensureFirebaseApp(): void` and `clearFirestoreCollections(names: string[]): Promise<void>` in `functions/test/helpers/emulator.ts`.

- [ ] **Step 1: Write the test helper and the failing tests**

`functions/test/helpers/emulator.ts`:

```ts
import { getApps, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

export function ensureFirebaseApp(): void {
  if (getApps().length === 0) {
    initializeApp();
  }
}

export async function clearFirestoreCollections(names: string[]): Promise<void> {
  const db = getFirestore();
  for (const name of names) {
    const snap = await db.collection(name).get();
    await Promise.all(snap.docs.map((doc) => doc.ref.delete()));
  }
}
```

`functions/test/lib/firestore.test.ts`:

```ts
import { Timestamp } from "firebase-admin/firestore";
import { getFirestore } from "firebase-admin/firestore";
import { ensureFirebaseApp, clearFirestoreCollections } from "../helpers/emulator";
import { findUserByTelegramId, getOrCreateUser, createTransaction } from "../../src/lib/firestore";

beforeAll(() => {
  ensureFirebaseApp();
});

afterEach(async () => {
  await clearFirestoreCollections(["users", "transactions"]);
});

describe("findUserByTelegramId", () => {
  it("returns null when no user exists", async () => {
    const result = await findUserByTelegramId("does-not-exist");
    expect(result).toBeNull();
  });
});

describe("getOrCreateUser", () => {
  it("creates a new user with default currency USD", async () => {
    const user = await getOrCreateUser("12345");
    expect(user.telegramId).toBe("12345");
    expect(user.currency).toBe("USD");
    expect(user.id).toBeTruthy();
  });

  it("returns the existing user on a second call instead of duplicating", async () => {
    const first = await getOrCreateUser("67890");
    const second = await getOrCreateUser("67890");
    expect(second.id).toBe(first.id);

    const db = getFirestore();
    const snap = await db.collection("users").where("telegramId", "==", "67890").get();
    expect(snap.size).toBe(1);
  });
});

describe("createTransaction", () => {
  it("creates a transaction document with the given fields", async () => {
    const user = await getOrCreateUser("11111");
    const transaction = await createTransaction({
      userId: user.id,
      amount: -500,
      currency: "USD",
      category: "test",
      description: "milestone 1 test transaction",
      source: "telegram_command",
      date: Timestamp.now(),
    });

    expect(transaction.id).toBeTruthy();
    expect(transaction.userId).toBe(user.id);
    expect(transaction.amount).toBe(-500);
    expect(transaction.createdAt).toBeInstanceOf(Timestamp);
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm test` (from repo root)
Expected: FAIL — `Cannot find module '../../src/lib/firestore'`.

- [ ] **Step 3: Implement the types and data access layer**

`functions/src/lib/types.ts`:

```ts
import { Timestamp } from "firebase-admin/firestore";

export interface User {
  id: string;
  telegramId: string;
  currency: string;
  createdAt: Timestamp;
}

export type TransactionSource = "telegram_command";

export interface Transaction {
  id: string;
  userId: string;
  amount: number;
  currency: string;
  category: string;
  description: string;
  source: TransactionSource;
  date: Timestamp;
  createdAt: Timestamp;
}

export interface CreateTransactionInput {
  userId: string;
  amount: number;
  currency: string;
  category: string;
  description: string;
  source: TransactionSource;
  date: Timestamp;
}
```

`functions/src/lib/firestore.ts`:

```ts
import { getApps, initializeApp } from "firebase-admin/app";
import { getFirestore, Timestamp, type Firestore } from "firebase-admin/firestore";
import type { User, Transaction, CreateTransactionInput } from "./types";

function db(): Firestore {
  if (getApps().length === 0) {
    initializeApp();
  }
  return getFirestore();
}

export async function findUserByTelegramId(telegramId: string): Promise<User | null> {
  const snap = await db()
    .collection("users")
    .where("telegramId", "==", telegramId)
    .limit(1)
    .get();

  if (snap.empty) {
    return null;
  }

  const doc = snap.docs[0];
  return { id: doc.id, ...(doc.data() as Omit<User, "id">) };
}

export async function getOrCreateUser(telegramId: string): Promise<User> {
  const existing = await findUserByTelegramId(telegramId);
  if (existing) {
    return existing;
  }

  const ref = db().collection("users").doc();
  const user: Omit<User, "id"> = {
    telegramId,
    currency: "USD",
    createdAt: Timestamp.now(),
  };
  await ref.set(user);
  return { id: ref.id, ...user };
}

export async function createTransaction(input: CreateTransactionInput): Promise<Transaction> {
  const ref = db().collection("transactions").doc();
  const transaction: Omit<Transaction, "id"> = {
    ...input,
    createdAt: Timestamp.now(),
  };
  await ref.set(transaction);
  return { id: ref.id, ...transaction };
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm test` (from repo root)
Expected: PASS — all `firestore.test.ts` and `smoke.test.ts` tests pass.

- [ ] **Step 5: Commit**

```bash
git add functions/src/lib/types.ts functions/src/lib/firestore.ts functions/test/helpers/emulator.ts functions/test/lib/firestore.test.ts
git commit -m "feat: add Firestore data access layer for users and transactions"
```

---

### Task 3: Confirmation Message Formatting

**Files:**
- Create: `functions/src/lib/format.ts`
- Test: `functions/test/lib/format.test.ts`

**Interfaces:**
- Consumes: `Transaction` type from `functions/src/lib/types.ts` (Task 2).
- Produces (used by Task 5): `formatConfirmation(transaction: Transaction): string`.

- [ ] **Step 1: Write the failing test**

`functions/test/lib/format.test.ts`:

```ts
import { Timestamp } from "firebase-admin/firestore";
import { formatConfirmation } from "../../src/lib/format";

describe("formatConfirmation", () => {
  it("formats an expense with a negative amount", () => {
    const message = formatConfirmation({
      id: "abc",
      userId: "user1",
      amount: -500,
      currency: "USD",
      category: "test",
      description: "milestone 1 test transaction",
      source: "telegram_command",
      date: Timestamp.now(),
      createdAt: Timestamp.now(),
    });
    expect(message).toBe("✅ Logged: -$5.00 · Test · Today");
  });

  it("formats income with a positive amount", () => {
    const message = formatConfirmation({
      id: "abc",
      userId: "user1",
      amount: 200000,
      currency: "USD",
      category: "salary",
      description: "",
      source: "telegram_command",
      date: Timestamp.now(),
      createdAt: Timestamp.now(),
    });
    expect(message).toBe("✅ Logged: +$2000.00 · Salary · Today");
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm --prefix functions test -- test/lib/format.test.ts`
Expected: FAIL — `Cannot find module '../../src/lib/format'`.

- [ ] **Step 3: Implement the formatter**

`functions/src/lib/format.ts`:

```ts
import type { Transaction } from "./types";

export function formatConfirmation(transaction: Transaction): string {
  const isExpense = transaction.amount < 0;
  const absValue = Math.abs(transaction.amount) / 100;
  const sign = isExpense ? "-" : "+";
  const categoryLabel =
    transaction.category.charAt(0).toUpperCase() + transaction.category.slice(1);
  return `✅ Logged: ${sign}$${absValue.toFixed(2)} · ${categoryLabel} · Today`;
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm --prefix functions test -- test/lib/format.test.ts`
Expected: PASS — 2 passed tests.

- [ ] **Step 5: Commit**

```bash
git add functions/src/lib/format.ts functions/test/lib/format.test.ts
git commit -m "feat: add transaction confirmation message formatter"
```

---

### Task 4: Webhook Secret Token Verification

**Files:**
- Create: `functions/src/secretToken.ts`
- Test: `functions/test/secretToken.test.ts`

**Interfaces:**
- Consumes: nothing.
- Produces (used by Task 6): `isValidSecretToken(headerValue: string | string[] | undefined, expected: string): boolean`.

- [ ] **Step 1: Write the failing test**

`functions/test/secretToken.test.ts`:

```ts
import { isValidSecretToken } from "../src/secretToken";

describe("isValidSecretToken", () => {
  it("returns true when the header matches the expected secret", () => {
    expect(isValidSecretToken("abc123", "abc123")).toBe(true);
  });

  it("returns false when the header does not match", () => {
    expect(isValidSecretToken("wrong", "abc123")).toBe(false);
  });

  it("returns false when the header is undefined", () => {
    expect(isValidSecretToken(undefined, "abc123")).toBe(false);
  });

  it("returns false when the header is an array", () => {
    expect(isValidSecretToken(["abc123"], "abc123")).toBe(false);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm --prefix functions test -- test/secretToken.test.ts`
Expected: FAIL — `Cannot find module '../src/secretToken'`.

- [ ] **Step 3: Implement the check**

`functions/src/secretToken.ts`:

```ts
export function isValidSecretToken(
  headerValue: string | string[] | undefined,
  expected: string
): boolean {
  return typeof headerValue === "string" && headerValue === expected;
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm --prefix functions test -- test/secretToken.test.ts`
Expected: PASS — 4 passed tests.

- [ ] **Step 5: Commit**

```bash
git add functions/src/secretToken.ts functions/test/secretToken.test.ts
git commit -m "feat: add Telegram webhook secret token verification"
```

---

### Task 5: Bot Commands (`/start`, `/testtx`)

**Files:**
- Create: `functions/src/bot.ts`
- Test: `functions/test/bot.test.ts`

**Interfaces:**
- Consumes:
  - `findUserByTelegramId`, `getOrCreateUser`, `createTransaction` from `functions/src/lib/firestore.ts` (Task 2)
  - `formatConfirmation` from `functions/src/lib/format.ts` (Task 3)
  - `ensureFirebaseApp`, `clearFirestoreCollections` from `functions/test/helpers/emulator.ts` (Task 2, test-only)
- Produces (used by Task 6): `createBot(token: string, config?: BotConfig<Context>): Bot` — a `grammy` `Bot` instance with `/start` and `/testtx` registered, plus a `bot.catch()` handler that replies with a generic error message and logs via `firebase-functions/logger`.

- [ ] **Step 1: Write the failing tests**

`functions/test/bot.test.ts`:

```ts
import { Bot } from "grammy";
import { getFirestore } from "firebase-admin/firestore";
import { ensureFirebaseApp, clearFirestoreCollections } from "./helpers/emulator";
import { createBot } from "../src/bot";

beforeAll(() => {
  ensureFirebaseApp();
});

afterEach(async () => {
  await clearFirestoreCollections(["users", "transactions"]);
});

const testBotInfo = {
  id: 1,
  is_bot: true as const,
  first_name: "TestBot",
  username: "test_bot",
  can_join_groups: true,
  can_read_all_group_messages: false,
  supports_inline_queries: false,
};

function fakeUpdate(text: string, telegramId: number, updateId: number) {
  return {
    update_id: updateId,
    message: {
      message_id: updateId,
      date: Math.floor(Date.now() / 1000),
      chat: { id: telegramId, type: "private" },
      from: { id: telegramId, is_bot: false, first_name: "Test" },
      text,
      entities: text.startsWith("/")
        ? [{ offset: 0, length: text.split(" ")[0].length, type: "bot_command" }]
        : undefined,
    },
  };
}

async function runUpdate(bot: Bot, text: string, telegramId: number, updateId: number): Promise<string[]> {
  const replies: string[] = [];
  bot.api.config.use((_prev, method, payload) => {
    if (method === "sendMessage" && "text" in payload) {
      replies.push(payload.text as string);
    }
    return Promise.resolve({ ok: true, result: {} } as any);
  });
  await bot.handleUpdate(fakeUpdate(text, telegramId, updateId) as any);
  return replies;
}

describe("/start", () => {
  it("creates a user and replies with a welcome message", async () => {
    const bot = createBot("test-token", { botInfo: testBotInfo });
    const replies = await runUpdate(bot, "/start", 111, 1);

    expect(replies).toEqual(["Welcome! Your account has been created."]);

    const db = getFirestore();
    const snap = await db.collection("users").where("telegramId", "==", "111").get();
    expect(snap.size).toBe(1);
  });

  it("replies with a welcome-back message on a second /start", async () => {
    const bot = createBot("test-token", { botInfo: testBotInfo });
    await runUpdate(bot, "/start", 222, 1);
    const replies = await runUpdate(bot, "/start", 222, 2);

    expect(replies).toEqual(["Welcome back! Your account is already set up."]);
  });
});

describe("/testtx", () => {
  it("replies asking the user to /start first when no user exists", async () => {
    const bot = createBot("test-token", { botInfo: testBotInfo });
    const replies = await runUpdate(bot, "/testtx", 333, 1);
    expect(replies).toEqual(["Please run /start first."]);
  });

  it("creates a transaction and replies with a confirmation after /start", async () => {
    const bot = createBot("test-token", { botInfo: testBotInfo });
    await runUpdate(bot, "/start", 444, 1);
    const replies = await runUpdate(bot, "/testtx", 444, 2);

    expect(replies).toEqual(["✅ Logged: -$5.00 · Test · Today"]);

    const db = getFirestore();
    const snap = await db.collection("transactions").where("category", "==", "test").get();
    expect(snap.size).toBe(1);
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm test` (from repo root)
Expected: FAIL — `Cannot find module '../src/bot'`.

- [ ] **Step 3: Implement the bot**

`functions/src/bot.ts`:

```ts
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
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm test` (from repo root)
Expected: PASS — all `bot.test.ts` tests pass alongside the earlier suites.

- [ ] **Step 5: Commit**

```bash
git add functions/src/bot.ts functions/test/bot.test.ts
git commit -m "feat: add /start and /testtx bot commands"
```

---

### Task 6: HTTPS Webhook Entry Point

**Files:**
- Create: `functions/src/index.ts`
- Test: `functions/test/index.test.ts`

**Interfaces:**
- Consumes:
  - `isValidSecretToken` from `functions/src/secretToken.ts` (Task 4)
  - `createBot` from `functions/src/bot.ts` (Task 5)
  - `ensureFirebaseApp`, `clearFirestoreCollections` from `functions/test/helpers/emulator.ts` (Task 2, test-only)
- Produces: the exported `telegramWebhook` Firebase Functions v2 `HttpsFunction` — the deployable entry point used in Task 7.

- [ ] **Step 1: Write the failing tests**

`functions/test/index.test.ts`:

```ts
import httpMocks from "node-mocks-http";
import { getFirestore } from "firebase-admin/firestore";
import { ensureFirebaseApp, clearFirestoreCollections } from "./helpers/emulator";
import { telegramWebhook } from "../src/index";

beforeAll(() => {
  process.env.TELEGRAM_BOT_TOKEN = "test-token";
  process.env.TELEGRAM_WEBHOOK_SECRET = "test-secret";
  ensureFirebaseApp();
});

afterEach(async () => {
  await clearFirestoreCollections(["users", "transactions"]);
});

describe("telegramWebhook", () => {
  it("rejects requests with a missing secret token", async () => {
    const req = httpMocks.createRequest({ method: "POST", url: "/", body: {} });
    const res = httpMocks.createResponse();

    await telegramWebhook(req as any, res as any);

    expect(res.statusCode).toBe(401);
  });

  it("rejects requests with the wrong secret token", async () => {
    const req = httpMocks.createRequest({
      method: "POST",
      url: "/",
      headers: { "x-telegram-bot-api-secret-token": "wrong" },
      body: {},
    });
    const res = httpMocks.createResponse();

    await telegramWebhook(req as any, res as any);

    expect(res.statusCode).toBe(401);
  });

  it("accepts a request with the correct secret token and processes a /start update", async () => {
    const req = httpMocks.createRequest({
      method: "POST",
      url: "/",
      headers: { "x-telegram-bot-api-secret-token": "test-secret" },
      body: {
        update_id: 1,
        message: {
          message_id: 1,
          date: Math.floor(Date.now() / 1000),
          chat: { id: 999, type: "private" },
          from: { id: 999, is_bot: false, first_name: "Test" },
          text: "/start",
          entities: [{ offset: 0, length: 6, type: "bot_command" }],
        },
      },
    });
    const res = httpMocks.createResponse();

    await telegramWebhook(req as any, res as any);

    expect(res.statusCode).toBe(200);

    const db = getFirestore();
    const snap = await db.collection("users").where("telegramId", "==", "999").get();
    expect(snap.size).toBe(1);
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm test` (from repo root)
Expected: FAIL — `Cannot find module '../src/index'`.

- [ ] **Step 3: Implement the webhook entry point**

`functions/src/index.ts`:

```ts
import { onRequest } from "firebase-functions/v2/https";
import { defineSecret } from "firebase-functions/params";
import { logger } from "firebase-functions";
import { webhookCallback } from "grammy";
import { createBot } from "./bot";
import { isValidSecretToken } from "./secretToken";

const telegramBotToken = defineSecret("TELEGRAM_BOT_TOKEN");
const telegramWebhookSecret = defineSecret("TELEGRAM_WEBHOOK_SECRET");

export const telegramWebhook = onRequest(
  { secrets: [telegramBotToken, telegramWebhookSecret] },
  async (req, res) => {
    if (!isValidSecretToken(req.header("X-Telegram-Bot-Api-Secret-Token"), telegramWebhookSecret.value())) {
      res.status(401).send("Unauthorized");
      return;
    }

    const bot = createBot(telegramBotToken.value());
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
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm test` (from repo root)
Expected: PASS — all suites pass (`smoke`, `firestore`, `format`, `secretToken`, `bot`, `index`).

- [ ] **Step 5: Commit**

```bash
git add functions/src/index.ts functions/test/index.test.ts
git commit -m "feat: add telegramWebhook HTTPS function with secret token verification"
```

---

### Task 7: Deploy & Manual End-to-End Verification

**Files:** none (deployment and manual verification only).

**Interfaces:**
- Consumes: the `telegramWebhook` function from Task 6, a real Firebase project, and a real Telegram bot token (from [@BotFather](https://t.me/BotFather)).
- Produces: a deployed, working bot reachable from a real Telegram client.

- [ ] **Step 1: Point the project at a real Firebase project**

Run: `npx firebase login` (interactive; opens a browser).
Run: `npx firebase projects:list` to find or create the project you'll use.
If you need a new one: `npx firebase projects:create <your-project-id>`.
Edit `.firebaserc`, replacing `"transactions-logger-dev"` with `<your-project-id>`.

- [ ] **Step 2: Enable Firestore in the real project**

Run: `npx firebase firestore:databases:create '(default)' --location=<your-region>` (pick a region close to you, e.g. `us-central`; this only needs to happen once per project).

- [ ] **Step 3: Set the Functions secrets**

Get a bot token from [@BotFather](https://t.me/BotFather) (send `/newbot` and follow the prompts). Generate a random webhook secret (any long random string), e.g.: `openssl rand -hex 32`.

Run:
```bash
npx firebase functions:secrets:set TELEGRAM_BOT_TOKEN
npx firebase functions:secrets:set TELEGRAM_WEBHOOK_SECRET
```
(Each prompts for the value interactively — paste the bot token and the generated secret respectively.)

- [ ] **Step 4: Deploy**

Run: `npx firebase deploy --only functions`
Expected: deploy succeeds, output includes the `telegramWebhook` function's HTTPS URL (looks like `https://<region>-<project-id>.cloudfunctions.net/telegramWebhook`).

- [ ] **Step 5: Register the webhook with Telegram**

Run, substituting your bot token, the deployed function URL, and the webhook secret you set in Step 3:

```bash
curl -X POST "https://api.telegram.org/bot<YOUR_BOT_TOKEN>/setWebhook" \
  -H "Content-Type: application/json" \
  -d '{"url": "<YOUR_FUNCTION_URL>", "secret_token": "<YOUR_WEBHOOK_SECRET>"}'
```
Expected response: `{"ok":true,"result":true,"description":"Webhook was set"}`.

- [ ] **Step 6: Verify end-to-end from a real Telegram client**

Open a chat with your bot in Telegram and send `/start`.
Expected: bot replies "Welcome! Your account has been created." Confirm in the Firebase console (Firestore tab) that a `users` document exists with your `telegramId`.

Send `/start` again.
Expected: bot replies "Welcome back! Your account is already set up." Confirm no second `users` document was created.

Send `/testtx`.
Expected: bot replies `✅ Logged: -$5.00 · Test · Today`. Confirm in the Firestore console that a `transactions` document exists with `category: "test"`, `amount: -500`, and `userId` matching your user doc's id.

- [ ] **Step 7: Commit the project id change**

```bash
git add .firebaserc
git commit -m "chore: point .firebaserc at the deployed Firebase project"
```

---

## Self-Review Notes

- **Spec coverage:** every section of the Milestone 1 design doc maps to a task — scaffolding (Task 1), data model (Task 2), confirmation formatting referenced in the bot flow section (Task 3), security/secret-token verification (Task 4), `/start` and `/testtx` bot flow (Task 5), the HTTPS entry point with try/catch + logging (Task 6), and the manual end-to-end testing section (Task 7). The "Out of Scope" list in the design doc is intentionally not covered here.
- **Type consistency:** `User`, `Transaction`, `CreateTransactionInput`, and `TransactionSource` (Task 2) are used identically by `format.ts` (Task 3), `bot.ts` (Task 5), and their tests. `formatConfirmation`, `isValidSecretToken`, and `createBot` signatures match between their defining task and every consuming task.
- **No placeholders:** every step has literal, runnable commands and complete code. The only user-supplied values are inherently external (real Firebase project id, real Telegram bot token, generated webhook secret) and are called out explicitly with exact commands to obtain/set them in Task 7.
