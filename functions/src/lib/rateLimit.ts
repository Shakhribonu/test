import { getApps, initializeApp, type App } from "firebase-admin/app";
import { getFirestore, Timestamp, type Firestore } from "firebase-admin/firestore";

const WINDOW_MS = 60_000;
const LIMIT = 10;

// See the matching comment in lib/firestore.ts: don't rely on getFirestore()'s
// implicit "[DEFAULT]"-named app lookup, which can miss an app registered
// under another name by an onCall function's own auth verification.
function adminApp(): App {
  const apps = getApps();
  return apps.length > 0 ? apps[0] : initializeApp();
}

function db(): Firestore {
  return getFirestore(adminApp());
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
