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
    const bot = createBot("test-token", { botInfo: testBotInfo as any });
    const replies = await runUpdate(bot, "/start", 111, 1);

    expect(replies).toEqual(["Welcome! Your account has been created."]);

    const db = getFirestore();
    const snap = await db.collection("users").where("telegramId", "==", "111").get();
    expect(snap.size).toBe(1);
  });

  it("replies with a welcome-back message on a second /start", async () => {
    const bot = createBot("test-token", { botInfo: testBotInfo as any });
    await runUpdate(bot, "/start", 222, 1);
    const replies = await runUpdate(bot, "/start", 222, 2);

    expect(replies).toEqual(["Welcome back! Your account is already set up."]);
  });
});

describe("/testtx", () => {
  it("replies asking the user to /start first when no user exists", async () => {
    const bot = createBot("test-token", { botInfo: testBotInfo as any });
    const replies = await runUpdate(bot, "/testtx", 333, 1);
    expect(replies).toEqual(["Please run /start first."]);
  });

  it("creates a transaction and replies with a confirmation after /start", async () => {
    const bot = createBot("test-token", { botInfo: testBotInfo as any });
    await runUpdate(bot, "/start", 444, 1);
    const replies = await runUpdate(bot, "/testtx", 444, 2);

    expect(replies).toEqual(["✅ Logged: -$5.00 · Test · Today"]);

    const db = getFirestore();
    const snap = await db.collection("transactions").where("category", "==", "test").get();
    expect(snap.size).toBe(1);
  });
});