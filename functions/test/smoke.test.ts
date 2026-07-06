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
