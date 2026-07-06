export function isValidSecretToken(
  headerValue: string | string[] | undefined,
  expected: string
): boolean {
  return typeof headerValue === "string" && headerValue === expected;
}
