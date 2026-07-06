import { Timestamp } from "firebase-admin/firestore";

const mockCreate = jest.fn();

jest.mock("@anthropic-ai/sdk", () => {
  return jest.fn().mockImplementation(() => ({
    messages: { create: mockCreate },
  }));
});

import { parseTransaction } from "../../src/lib/parseTransaction";

function toolUseResponse(input: Record<string, unknown>) {
  return {
    content: [{ type: "tool_use", id: "toolu_1", name: "record_transaction", input }],
  };
}

beforeEach(() => {
  mockCreate.mockReset();
});

describe("parseTransaction", () => {
  it("returns a parsed transaction for a valid tool call", async () => {
    mockCreate.mockResolvedValue(
      toolUseResponse({
        amount: 5,
        currency: "USD",
        type: "expense",
        category: "food",
        description: "coffee",
        date: "2026-07-06",
      })
    );

    const result = await parseTransaction("fake-key", "coffee 5 dollars", "USD");

    expect(result).toEqual({
      amount: -500,
      currency: "USD",
      category: "food",
      description: "coffee",
      date: Timestamp.fromDate(new Date("2026-07-06")),
    });
  });

  it("converts income to a positive amount", async () => {
    mockCreate.mockResolvedValue(
      toolUseResponse({
        amount: 1700,
        currency: "UZS",
        type: "income",
        category: "salary",
        description: "AAB CLICK OPLATA",
        date: "2026-07-06",
      })
    );

    const result = await parseTransaction("fake-key", "bank alert text", "USD");

    expect(result?.amount).toBe(170000);
    expect(result?.currency).toBe("UZS");
  });

  it("returns null when no tool_use block is present", async () => {
    mockCreate.mockResolvedValue({ content: [{ type: "text", text: "I can't help with that." }] });

    const result = await parseTransaction("fake-key", "asdkjasdlkj", "USD");

    expect(result).toBeNull();
  });

  it("returns null when the category is invalid", async () => {
    mockCreate.mockResolvedValue(
      toolUseResponse({
        amount: 5,
        currency: "USD",
        type: "expense",
        category: "crypto",
        description: "",
        date: "2026-07-06",
      })
    );

    const result = await parseTransaction("fake-key", "text", "USD");

    expect(result).toBeNull();
  });

  it("returns null when the date is not parseable", async () => {
    mockCreate.mockResolvedValue(
      toolUseResponse({
        amount: 5,
        currency: "USD",
        type: "expense",
        category: "food",
        description: "",
        date: "not-a-date",
      })
    );

    const result = await parseTransaction("fake-key", "text", "USD");

    expect(result).toBeNull();
  });

  it("returns null when the Anthropic request throws", async () => {
    mockCreate.mockRejectedValue(new Error("network error"));

    const result = await parseTransaction("fake-key", "text", "USD");

    expect(result).toBeNull();
  });
});
