import httpMocks from "node-mocks-http";
import {getFirestore} from "firebase-admin/firestore";
import {ensureFirebaseApp, clearFirestoreCollections} from "./helpers/emulator";

const testBotInfo = {
    id: 1,
    is_bot: true as const,
    first_name: "TestBot",
    username: "test_bot",
    can_join_groups: true,
    can_read_all_group_messages: false,
    supports_inline_queries: false,
};

// Mock grammy BEFORE importing the webhook
jest.mock("grammy", () => {
    const actual = jest.requireActual("grammy");
    const {Bot} = actual;

    class MockedBot extends Bot {
        constructor(token: string, config?: any) {
            super(token, {...config, botInfo: testBotInfo} as any);
            // Intercept all API calls
            this.api.config.use((_prev: any, method: string, payload: any) => {
                if (method === "getMe") {
                    return Promise.resolve({ok: true, result: testBotInfo} as any);
                }
                if (method === "sendMessage") {
                    return Promise.resolve({ok: true, result: {message_id: 1}} as any);
                }
                return Promise.resolve({ok: true, result: {}} as any);
            });
        }
    }

    return {
        ...actual,
        Bot: MockedBot,
    };
});

import {telegramWebhook} from "../src/index";

beforeAll(() => {
    process.env.TELEGRAM_BOT_TOKEN = "test-token";
    process.env.TELEGRAM_WEBHOOK_SECRET = "test-secret";
    process.env.ANTHROPIC_API_KEY = "test-anthropic-key";
    ensureFirebaseApp();
});

afterEach(async () => {
    await clearFirestoreCollections(["users", "transactions"]);
});

describe("telegramWebhook", () => {
    it("rejects requests with a missing secret token", async () => {
        const req = httpMocks.createRequest({method: "POST", url: "/", body: {}});
        const res = httpMocks.createResponse();

        await telegramWebhook(req as any, res as any);

        expect(res.statusCode).toBe(401);
    });

    it("rejects requests with the wrong secret token", async () => {
        const req = httpMocks.createRequest({
            method: "POST",
            url: "/",
            headers: {"x-telegram-bot-api-secret-token": "wrong"},
            body: {},
        });
        const res = httpMocks.createResponse();

        await telegramWebhook(req as any, res as any);

        expect(res.statusCode).toBe(401);
    });

    it("accepts a request with the correct secret token and processes a /start update", async () => {
        const req = httpMocks.createRequest({
            method: "POST",
            url: "/",
            headers: {"x-telegram-bot-api-secret-token": "test-secret"},
            body: {
                update_id: 1,
                message: {
                    message_id: 1,
                    date: Math.floor(Date.now() / 1000),
                    chat: {id: 999, type: "private"},
                    from: {id: 999, is_bot: false, first_name: "Test"},
                    text: "/start",
                    entities: [{offset: 0, length: 6, type: "bot_command"}],
                },
            },
        });
        const res = httpMocks.createResponse();

        await telegramWebhook(req as any, res as any);

        expect(res.statusCode).toBe(200);

        const db = getFirestore();
        const snap = await db.collection("users").where("telegramId", "==", "999").get();
        expect(snap.size).toBe(1);
    });
});