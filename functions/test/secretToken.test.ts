import { isValidSecretToken } from "../src/secretToken";

describe("isValidSecretToken", () => {
  it("returns true when the header matches the expected secret", () => {
    expect(isValidSecretToken("abc123", "abc123")).toBe(true);
  });

  it("returns false when the header does not match", () => {
    expect(isValidSecretToken("wrong", "abc123")).toBe(false);
  });

  it("returns false when the header is undefined", () => {
    expect(isValidSecretToken(undefined, "abc123")).toBe(false);
  });

  it("returns false when the header is an array", () => {
    expect(isValidSecretToken(["abc123"], "abc123")).toBe(false);
  });
});
