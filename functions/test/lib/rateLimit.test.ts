import { ensureFirebaseApp, clearFirestoreCollections } from "../helpers/emulator";
import { checkRateLimit } from "../../src/lib/rateLimit";

beforeAll(() => {
  ensureFirebaseApp();
});

afterEach(async () => {
  await clearFirestoreCollections(["rate_limits"]);
});

describe("checkRateLimit", () => {
  it("allows the first request for a new user", async () => {
    const allowed = await checkRateLimit("user-a");
    expect(allowed).toBe(true);
  });

  it("allows up to 10 requests within the window and blocks the 11th", async () => {
    for (let i = 0; i < 10; i++) {
      expect(await checkRateLimit("user-b")).toBe(true);
    }
    expect(await checkRateLimit("user-b")).toBe(false);
  });

  it("tracks separate windows per user", async () => {
    for (let i = 0; i < 10; i++) {
      await checkRateLimit("user-c");
    }
    expect(await checkRateLimit("user-c")).toBe(false);
    expect(await checkRateLimit("user-d")).toBe(true);
  });
});
