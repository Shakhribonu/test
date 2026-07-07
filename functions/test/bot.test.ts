import { Bot } from "grammy";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { ensureFirebaseApp, clearFirestoreCollections } from "./helpers/emulator";
import { createBot } from "../src/bot";
import { parseTransaction } from "../src/lib/parseTransaction";

jest.mock("../src/lib/parseTransaction");

const mockedParseTransaction = parseTransaction as jest.MockedFunction<typeof parseTransaction>;

beforeAll(() => {
  ensureFirebaseApp();
});

afterEach(async () => {
  mockedParseTransaction.mockReset();
  await clearFirestoreCollections(["users", "transactions", "rate_limits", "telegram_link_codes"]);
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

function newBot(): Bot {
  return createBot("test-token", "test-anthropic-key", { botInfo: testBotInfo as any });
}

describe("/start", () => {
  it("creates a user and replies with a welcome message", async () => {
    const bot = newBot();
    const replies = await runUpdate(bot, "/start", 111, 1);

    expect(replies).toEqual(["Welcome! Your account has been created."]);

    const db = getFirestore();
    const snap = await db.collection("users").where("telegramId", "==", "111").get();
    expect(snap.size).toBe(1);
  });

  it("replies with a welcome-back message on a second /start", async () => {
    const bot = newBot();
    await runUpdate(bot, "/start", 222, 1);
    const replies = await runUpdate(bot, "/start", 222, 2);

    expect(replies).toEqual(["Welcome back! Your account is already set up."]);
  });
});

describe("/add", () => {
  it("replies asking the user to /start first when no user exists", async () => {
    const bot = newBot();
    const replies = await runUpdate(bot, "/add 5 food coffee", 301, 1);
    expect(replies).toEqual(["Please run /start first."]);
  });

  it("logs an expense with no sign", async () => {
    const bot = newBot();
    await runUpdate(bot, "/start", 302, 1);
    const replies = await runUpdate(bot, "/add 5 food coffee", 302, 2);

    expect(replies).toEqual(["✅ Logged: -5.00 USD · Food · Today"]);

    const db = getFirestore();
    const snap = await db.collection("transactions").where("category", "==", "food").get();
    expect(snap.size).toBe(1);
    expect(snap.docs[0].data().amount).toBe(-500);
    expect(snap.docs[0].data().source).toBe("telegram_command");
    expect(snap.docs[0].data().description).toBe("coffee");
  });

  it("logs income with a plus sign", async () => {
    const bot = newBot();
    await runUpdate(bot, "/start", 303, 1);
    const replies = await runUpdate(bot, "/add +2000 salary", 303, 2);

    expect(replies).toEqual(["✅ Logged: +2000.00 USD · Salary · Today"]);
  });

  it("rejects an unknown category without saving anything", async () => {
    const bot = newBot();
    await runUpdate(bot, "/start", 304, 1);
    const replies = await runUpdate(bot, "/add 5 crypto", 304, 2);

    expect(replies[0]).toMatch(/^Unknown category\. Choose one of:/);

    const db = getFirestore();
    const snap = await db.collection("transactions").get();
    expect(snap.size).toBe(0);
  });

  it("rejects a missing amount or category", async () => {
    const bot = newBot();
    await runUpdate(bot, "/start", 305, 1);
    const replies = await runUpdate(bot, "/add", 305, 2);

    expect(replies).toEqual(["Usage: /add <amount> <category> [note]"]);
  });
});

describe("free-text messages", () => {
  it("replies asking the user to /start first when no user exists", async () => {
    const bot = newBot();
    const replies = await runUpdate(bot, "coffee 5 dollars", 401, 1);
    expect(replies).toEqual(["Please run /start first."]);
  });

  it("logs a transaction parsed from free text", async () => {
    mockedParseTransaction.mockResolvedValue({
      amount: -500,
      currency: "USD",
      category: "food",
      description: "coffee",
      date: Timestamp.now(),
    });

    const bot = newBot();
    await runUpdate(bot, "/start", 402, 1);
    const replies = await runUpdate(bot, "coffee 5 dollars", 402, 2);

    expect(replies).toEqual(["✅ Logged: -5.00 USD · Food · Today"]);

    const db = getFirestore();
    const snap = await db.collection("transactions").where("category", "==", "food").get();
    expect(snap.size).toBe(1);
    expect(snap.docs[0].data().source).toBe("telegram_freetext");
  });

  it("replies with a rejection message when parsing fails", async () => {
    mockedParseTransaction.mockResolvedValue(null);

    const bot = newBot();
    await runUpdate(bot, "/start", 403, 1);
    const replies = await runUpdate(bot, "asdkjasdlkj", 403, 2);

    expect(replies).toEqual(["Couldn't understand that. Try /add <amount> <category> [note] instead."]);
  });

  it("replies with a generic message for unrecognized slash commands", async () => {
    const bot = newBot();
    const replies = await runUpdate(bot, "/frobnicate", 404, 1);
    expect(replies).toEqual(["Unknown command."]);
  });
});

describe("forwarded bank SMS", () => {
  function todayDDMMYYYY(): string {
    const now = new Date();
    const day = String(now.getUTCDate()).padStart(2, "0");
    const month = String(now.getUTCMonth() + 1).padStart(2, "0");
    return `${day}.${month}.${now.getUTCFullYear()}`;
  }

  function bankSmsMessage(): string {
    return [
      "💸 To'lov",
      "➖ 1.700,00 UZS",
      "📍 TRANSPORT TOLOV>TOS",
      "💳 HUMOCARD *5958",
      `🕓 10:28 ${todayDDMMYYYY()}`,
      "💰 3.196.885,92 UZS",
    ].join("\n");
  }

  it("logs a transaction parsed deterministically, without calling the AI parser", async () => {
    const bot = newBot();
    await runUpdate(bot, "/start", 701, 1);
    const replies = await runUpdate(bot, bankSmsMessage(), 701, 2);

    expect(replies).toEqual(["✅ Logged: -1700.00 UZS · Transport · Today"]);
    expect(mockedParseTransaction).not.toHaveBeenCalled();

    const db = getFirestore();
    const snap = await db.collection("transactions").where("userId", "!=", "").get();
    expect(snap.docs[0].data().source).toBe("telegram_freetext");
  });
});

describe("/undo", () => {
  it("replies asking the user to /start first when no user exists", async () => {
    const bot = newBot();
    const replies = await runUpdate(bot, "/undo", 607, 1);
    expect(replies).toEqual(["Please run /start first."]);
  });

  it("replies when there is nothing to undo", async () => {
    const bot = newBot();
    await runUpdate(bot, "/start", 608, 1);
    const replies = await runUpdate(bot, "/undo", 608, 2);
    expect(replies).toEqual(["No transactions to undo."]);
  });

  it("removes only the most recently logged transaction", async () => {
    const bot = newBot();
    await runUpdate(bot, "/start", 609, 1);
    await runUpdate(bot, "/add 5 food coffee", 609, 2);
    await runUpdate(bot, "/add 10 transport taxi", 609, 3);

    const replies = await runUpdate(bot, "/undo", 609, 4);
    expect(replies).toEqual(["🗑 Removed: -10.00 USD · Transport · Today"]);

    const db = getFirestore();
    const snap = await db.collection("transactions").get();
    expect(snap.size).toBe(1);
    expect(snap.docs[0].data().category).toBe("food");
  });
});

describe("/link", () => {
  it("replies asking the user to /start first when no user exists", async () => {
    const bot = newBot();
    const replies = await runUpdate(bot, "/link", 610, 1);
    expect(replies).toEqual(["Please run /start first."]);
  });

  it("replies with a 6-digit linking code and stores it", async () => {
    const bot = newBot();
    await runUpdate(bot, "/start", 611, 1);
    const replies = await runUpdate(bot, "/link", 611, 2);

    expect(replies[0]).toMatch(/^Your linking code is \d{6}\./);

    const code = replies[0].match(/\d{6}/)?.[0];
    const db = getFirestore();
    const doc = await db.collection("telegram_link_codes").doc(code as string).get();
    expect(doc.exists).toBe(true);
  });
});

describe("/balance", () => {
  it("replies asking the user to /start first when no user exists", async () => {
    const bot = newBot();
    const replies = await runUpdate(bot, "/balance", 601, 1);
    expect(replies).toEqual(["Please run /start first."]);
  });

  it("reports no transactions for a new user", async () => {
    const bot = newBot();
    await runUpdate(bot, "/start", 602, 1);
    const replies = await runUpdate(bot, "/balance", 602, 2);
    expect(replies).toEqual(["Balance: no transactions."]);
  });

  it("sums all transactions regardless of date", async () => {
    const bot = newBot();
    await runUpdate(bot, "/start", 603, 1);
    await runUpdate(bot, "/add 5 food coffee", 603, 2);
    await runUpdate(bot, "/add +20 salary", 603, 3);
    const replies = await runUpdate(bot, "/balance", 603, 4);
    expect(replies).toEqual(["Balance: +15.00 USD (2 transactions)"]);
  });
});

describe("/today", () => {
  it("only includes transactions from today", async () => {
    const bot = newBot();
    await runUpdate(bot, "/start", 604, 1);
    await runUpdate(bot, "/add 5 food coffee", 604, 2);

    const db = getFirestore();
    const oldSnap = await db.collection("transactions").where("category", "==", "food").get();
    await oldSnap.docs[0].ref.update({ date: Timestamp.fromDate(new Date(Date.UTC(2020, 0, 1))) });

    const replies = await runUpdate(bot, "/today", 604, 3);
    expect(replies).toEqual(["Today: no transactions."]);
  });
});

describe("/categories", () => {
  it("lists the fixed category set", async () => {
    const bot = newBot();
    const replies = await runUpdate(bot, "/categories", 605, 1);
    expect(replies[0]).toMatch(/^Categories: food, transport, shopping/);
  });
});

describe("/help", () => {
  it("lists the available commands", async () => {
    const bot = newBot();
    const replies = await runUpdate(bot, "/help", 606, 1);
    expect(replies[0]).toContain("/add <amount> <category> [note]");
  });
});

describe("rate limiting", () => {
  it("blocks free-text parsing after 10 messages per minute", async () => {
    mockedParseTransaction.mockResolvedValue({
      amount: -100,
      currency: "USD",
      category: "other",
      description: "",
      date: Timestamp.now(),
    });

    const bot = newBot();
    await runUpdate(bot, "/start", 501, 1);
    for (let i = 0; i < 10; i++) {
      const replies = await runUpdate(bot, `message ${i}`, 501, i + 2);
      expect(replies[0]).toMatch(/^✅ Logged:/);
    }

    const replies = await runUpdate(bot, "one more", 501, 12);
    expect(replies).toEqual(["Too many messages, please slow down."]);
  });
});
