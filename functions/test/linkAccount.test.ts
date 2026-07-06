import { Timestamp, getFirestore } from "firebase-admin/firestore";
import { HttpsError, type CallableRequest } from "firebase-functions/v2/https";
import { ensureFirebaseApp, clearFirestoreCollections } from "./helpers/emulator";
import { getOrCreateUser, createLinkCode } from "../src/lib/firestore";
import { handleLinkTelegramAccount } from "../src/linkAccount";

beforeAll(() => {
  ensureFirebaseApp();
});

afterEach(async () => {
  await clearFirestoreCollections(["users", "telegram_link_codes"]);
});

function fakeRequest(data: { code: string }, uid?: string): CallableRequest<{ code: string }> {
  return {
    data,
    auth: uid ? ({ uid, token: {} } as CallableRequest<{ code: string }>["auth"]) : undefined,
  } as CallableRequest<{ code: string }>;
}

describe("handleLinkTelegramAccount", () => {
  it("throws unauthenticated when there is no auth context", async () => {
    await expect(handleLinkTelegramAccount(fakeRequest({ code: "123456" }))).rejects.toBeInstanceOf(HttpsError);
  });

  it("throws invalid-argument for a malformed code", async () => {
    await expect(handleLinkTelegramAccount(fakeRequest({ code: "abc" }, "uid1"))).rejects.toBeInstanceOf(HttpsError);
  });

  it("throws not-found for an unknown code", async () => {
    await expect(handleLinkTelegramAccount(fakeRequest({ code: "000000" }, "uid1"))).rejects.toBeInstanceOf(
      HttpsError
    );
  });

  it("links the user and consumes the code on success", async () => {
    const user = await getOrCreateUser("55555");
    const code = await createLinkCode(user.id);

    const result = await handleLinkTelegramAccount(fakeRequest({ code }, "uid-abc"));
    expect(result).toEqual({ success: true });

    const db = getFirestore();
    const userDoc = await db.collection("users").doc(user.id).get();
    expect(userDoc.data()?.firebaseUid).toBe("uid-abc");

    const codeDoc = await db.collection("telegram_link_codes").doc(code).get();
    expect(codeDoc.exists).toBe(false);
  });

  it("rejects an expired code", async () => {
    const user = await getOrCreateUser("66666");
    const db = getFirestore();
    await db.collection("telegram_link_codes").doc("111111").set({
      userId: user.id,
      expiresAt: Timestamp.fromMillis(Date.now() - 1000),
    });

    await expect(handleLinkTelegramAccount(fakeRequest({ code: "111111" }, "uid-xyz"))).rejects.toBeInstanceOf(
      HttpsError
    );
  });
});
