import { startOfTodayUTC, startOfWeekUTC, startOfMonthUTC } from "../../src/lib/dateRanges";

const now = new Date(Date.UTC(2026, 6, 15, 14, 30, 0)); // 2026-07-15T14:30:00Z

describe("startOfTodayUTC", () => {
  it("returns midnight UTC of the given day", () => {
    const result = startOfTodayUTC(now).toDate();
    expect(result.toISOString()).toBe("2026-07-15T00:00:00.000Z");
  });
});

describe("startOfWeekUTC", () => {
  it("returns exactly 7 days before the given time", () => {
    const result = startOfWeekUTC(now).toDate();
    expect(result.toISOString()).toBe("2026-07-08T14:30:00.000Z");
  });
});

describe("startOfMonthUTC", () => {
  it("returns midnight UTC on the 1st of the given month", () => {
    const result = startOfMonthUTC(now).toDate();
    expect(result.toISOString()).toBe("2026-07-01T00:00:00.000Z");
  });
});
