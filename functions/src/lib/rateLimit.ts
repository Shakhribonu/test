import { getApps, initializeApp } from "firebase-admin/app";
import { getFirestore, Timestamp, type Firestore } from "firebase-admin/firestore";

const WINDOW_MS = 60_000;
const LIMIT = 10;

function db(): Firestore {
  if (getApps().length === 0) {
    initializeApp();
  }
  return getFirestore();
}

interface RateLimitDoc {
  windowStart: Timestamp;
  count: number;
}

export async function checkRateLimit(userId: string): Promise<boolean> {
  const ref = db().collection("rate_limits").doc(userId);
  const snap = await ref.get();
  const now = Date.now();

  if (!snap.exists) {
    await ref.set({ windowStart: Timestamp.fromMillis(now), count: 1 });
    return true;
  }

  const data = snap.data() as RateLimitDoc;
  if (now - data.windowStart.toMillis() >= WINDOW_MS) {
    await ref.set({ windowStart: Timestamp.fromMillis(now), count: 1 });
    return true;
  }

  if (data.count >= LIMIT) {
    return false;
  }

  await ref.update({ count: data.count + 1 });
  return true;
}
