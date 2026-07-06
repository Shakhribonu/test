import { Timestamp } from "firebase-admin/firestore";
import { getFirestore } from "firebase-admin/firestore";
import { ensureFirebaseApp, clearFirestoreCollections } from "../helpers/emulator";
import {
  findUserByTelegramId,
  getOrCreateUser,
  createTransaction,
  listTransactions,
  deleteLatestTransaction,
  createLinkCode,
  consumeLinkCode,
  attachFirebaseUid,
} from "../../src/lib/firestore";

beforeAll(() => {
  ensureFirebaseApp();
});

afterEach(async () => {
  await clearFirestoreCollections(["users", "transactions", "telegram_link_codes"]);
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

describe("listTransactions", () => {
  it("returns only the given user's transactions", async () => {
    const userA = await getOrCreateUser("aaaaa");
    const userB = await getOrCreateUser("bbbbb");
    await createTransaction({
      userId: userA.id,
      amount: -500,
      currency: "USD",
      category: "food",
      description: "",
      source: "telegram_command",
      date: Timestamp.now(),
    });
    await createTransaction({
      userId: userB.id,
      amount: -100,
      currency: "USD",
      category: "food",
      description: "",
      source: "telegram_command",
      date: Timestamp.now(),
    });

    const results = await listTransactions(userA.id);
    expect(results).toHaveLength(1);
    expect(results[0].userId).toBe(userA.id);
  });

  it("excludes transactions dated before the given timestamp", async () => {
    const user = await getOrCreateUser("ccccc");
    const oldDate = Timestamp.fromDate(new Date(Date.UTC(2020, 0, 1)));
    const recentDate = Timestamp.now();
    await createTransaction({
      userId: user.id,
      amount: -500,
      currency: "USD",
      category: "food",
      description: "old",
      source: "telegram_command",
      date: oldDate,
    });
    await createTransaction({
      userId: user.id,
      amount: -700,
      currency: "USD",
      category: "food",
      description: "recent",
      source: "telegram_command",
      date: recentDate,
    });

    const since = Timestamp.fromDate(new Date(Date.UTC(2025, 0, 1)));
    const results = await listTransactions(user.id, since);
    expect(results).toHaveLength(1);
    expect(results[0].description).toBe("recent");
  });
});

describe("deleteLatestTransaction", () => {
  it("returns null when the user has no transactions", async () => {
    const user = await getOrCreateUser("ddddd");
    const result = await deleteLatestTransaction(user.id);
    expect(result).toBeNull();
  });

  it("deletes and returns the most recently created transaction", async () => {
    const user = await getOrCreateUser("eeeee");
    await createTransaction({
      userId: user.id,
      amount: -500,
      currency: "USD",
      category: "food",
      description: "first",
      source: "telegram_command",
      date: Timestamp.now(),
    });
    await createTransaction({
      userId: user.id,
      amount: -700,
      currency: "USD",
      category: "food",
      description: "second",
      source: "telegram_command",
      date: Timestamp.now(),
    });

    const removed = await deleteLatestTransaction(user.id);
    expect(removed?.description).toBe("second");

    const db = getFirestore();
    const remaining = await db.collection("transactions").where("userId", "==", user.id).get();
    expect(remaining.size).toBe(1);
    expect(remaining.docs[0].data().description).toBe("first");
  });

  it("only deletes the given user's transaction", async () => {
    const userA = await getOrCreateUser("fffff");
    const userB = await getOrCreateUser("ggggg");
    await createTransaction({
      userId: userA.id,
      amount: -500,
      currency: "USD",
      category: "food",
      description: "a",
      source: "telegram_command",
      date: Timestamp.now(),
    });
    await createTransaction({
      userId: userB.id,
      amount: -600,
      currency: "USD",
      category: "food",
      description: "b",
      source: "telegram_command",
      date: Timestamp.now(),
    });

    await deleteLatestTransaction(userA.id);

    const db = getFirestore();
    const remaining = await db.collection("transactions").where("userId", "==", userB.id).get();
    expect(remaining.size).toBe(1);
  });
});

describe("createLinkCode / consumeLinkCode", () => {
  it("creates a 6-digit code that resolves back to the user", async () => {
    const user = await getOrCreateUser("hhhhh");
    const code = await createLinkCode(user.id);

    expect(code).toMatch(/^\d{6}$/);
    const resolved = await consumeLinkCode(code);
    expect(resolved).toBe(user.id);
  });

  it("returns null and does not resolve twice for the same code", async () => {
    const user = await getOrCreateUser("iiiii");
    const code = await createLinkCode(user.id);

    await consumeLinkCode(code);
    const secondAttempt = await consumeLinkCode(code);
    expect(secondAttempt).toBeNull();
  });

  it("returns null for an unknown code", async () => {
    const resolved = await consumeLinkCode("000000");
    expect(resolved).toBeNull();
  });

  it("returns null for an expired code", async () => {
    const user = await getOrCreateUser("jjjjj");
    const db = getFirestore();
    await db.collection("telegram_link_codes").doc("123123").set({
      userId: user.id,
      expiresAt: Timestamp.fromMillis(Date.now() - 1000),
    });

    const resolved = await consumeLinkCode("123123");
    expect(resolved).toBeNull();
  });
});

describe("attachFirebaseUid", () => {
  it("sets the firebaseUid field on the user document", async () => {
    const user = await getOrCreateUser("kkkkk");
    await attachFirebaseUid(user.id, "firebase-uid-1");

    const db = getFirestore();
    const doc = await db.collection("users").doc(user.id).get();
    expect(doc.data()?.firebaseUid).toBe("firebase-uid-1");
  });
});
