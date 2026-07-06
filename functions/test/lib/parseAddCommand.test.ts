import { parseAddCommand } from "../../src/lib/parseAddCommand";

describe("parseAddCommand", () => {
  it("parses an expense with no sign as a negative amount", () => {
    const result = parseAddCommand("5 food coffee");
    expect(result).toEqual({ ok: true, amount: -500, category: "food", description: "coffee" });
  });

  it("parses income with a plus sign as a positive amount", () => {
    const result = parseAddCommand("+2000 salary");
    expect(result).toEqual({ ok: true, amount: 200000, category: "salary", description: "" });
  });

  it("matches category case-insensitively", () => {
    const result = parseAddCommand("5 FOOD");
    expect(result).toEqual({ ok: true, amount: -500, category: "food", description: "" });
  });

  it("joins remaining tokens into the description", () => {
    const result = parseAddCommand("5 food morning coffee run");
    expect(result).toEqual({
      ok: true,
      amount: -500,
      category: "food",
      description: "morning coffee run",
    });
  });

  it("rejects a missing category", () => {
    const result = parseAddCommand("5");
    expect(result).toEqual({ ok: false, reason: "usage" });
  });

  it("rejects a non-numeric amount", () => {
    const result = parseAddCommand("abc food");
    expect(result).toEqual({ ok: false, reason: "usage" });
  });

  it("rejects an unknown category", () => {
    const result = parseAddCommand("5 crypto");
    expect(result).toEqual({ ok: false, reason: "invalid_category" });
  });
});
