import { onCall, HttpsError, type CallableRequest } from "firebase-functions/v2/https";
import { consumeLinkCode, attachFirebaseUid } from "./lib/firestore";

interface LinkAccountData {
  code: string;
}

export async function handleLinkTelegramAccount(
  request: CallableRequest<LinkAccountData>
): Promise<{ success: true }> {
  if (!request.auth) {
    throw new HttpsError("unauthenticated", "Must be signed in.");
  }

  const code = request.data?.code;
  if (typeof code !== "string" || !/^\d{6}$/.test(code)) {
    throw new HttpsError("invalid-argument", "Invalid code.");
  }

  const userId = await consumeLinkCode(code);
  if (!userId) {
    throw new HttpsError("not-found", "Code not found or expired.");
  }

  await attachFirebaseUid(userId, request.auth.uid);
  return { success: true };
}

export const linkTelegramAccount = onCall(handleLinkTelegramAccount);