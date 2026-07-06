import { Timestamp } from "firebase-admin/firestore";

export function startOfTodayUTC(now: Date = new Date()): Timestamp {
  return Timestamp.fromDate(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())));
}

export function startOfWeekUTC(now: Date = new Date()): Timestamp {
  return Timestamp.fromMillis(now.getTime() - 7 * 24 * 60 * 60 * 1000);
}

export function startOfMonthUTC(now: Date = new Date()): Timestamp {
  return Timestamp.fromDate(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)));
}
