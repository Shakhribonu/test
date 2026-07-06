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
