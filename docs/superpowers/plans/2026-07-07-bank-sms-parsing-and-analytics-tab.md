# Bank SMS Parsing + Analytics Tab Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a deterministic parser so forwarded Uzbek bank-SMS notifications are logged without depending on the paid Claude API call, and add an "Analytics" tab to the web dashboard with category and trend charts.

**Architecture:** Backend: a new regex-based parser (`parseBankSms.ts`) runs before the existing Claude-based `parseTransaction()` in the bot's free-text handler, falling through to it for anything that doesn't match the bank-SMS shape. Frontend: a new Pinia store centralizes the Firestore transaction subscription (currently owned by `TransactionList.vue` alone) so a new `Analytics.vue` component can read the same data; `DashboardView.vue` gets a local tab switcher between the two.

**Tech Stack:** TypeScript, Firebase Functions v2 + grammy (bot), Vue 3 + Pinia + vue-chartjs/chart.js (web), Jest (functions tests), Vitest (new — web tests).

## Global Constraints

- Amounts are stored as integers in the smallest currency unit (×100), negative = expense, positive = income — from the spec and existing `format.ts`/`parseTransaction.ts` convention.
- Bank-SMS-derived transactions reuse the existing `"telegram_freetext"` `TransactionSource` — no new enum value.
- The period switcher (Month / 3mo / All time) applies to the Analytics tab only; the Transactions tab always shows the full ledger.
- Category guesses are best-effort; unmatched text defaults to `"other"` — users can correct it via the existing inline edit in the transaction list.
- Chart categorical colors come from `docs/superpowers/specs/2026-07-07-bank-sms-parsing-and-analytics-tab-design.md`'s validated palette (dataviz skill), stored as CSS custom properties in `web/src/style.css` alongside the existing design tokens.

---

### Task 1: Deterministic bank SMS parser

**Files:**
- Create: `functions/src/lib/parseBankSms.ts`
- Test: `functions/test/lib/parseBankSms.test.ts`

**Interfaces:**
- Consumes: `ParsedTransaction` type and nothing else from `functions/src/lib/parseTransaction.ts` (import as `type`). `Category`/`normalizeCategory` are not needed here — categories are assigned directly from a fixed literal list, no normalization pass required.
- Produces: `parseBankSms(text: string, defaultCurrency: string): ParsedTransaction | null` — consumed by Task 2.

- [ ] **Step 1: Write the failing tests**

Create `functions/test/lib/parseBankSms.test.ts`:

```ts
import { Timestamp } from "firebase-admin/firestore";
import { parseBankSms } from "../../src/lib/parseBankSms";

const SAMPLE = [
  "💸 To'lov",
  "➖ 1.700,00 UZS",
  "📍 TRANSPORT TOLOV>TOS",
  "💳 HUMOCARD *5958",
  "🕓 10:28 05.07.2026",
  "💰 3.196.885,92 UZS",
].join("\n");

describe("parseBankSms", () => {
  it("parses the Humo/Uzcard expense notification format", () => {
    const result = parseBankSms(SAMPLE, "USD");

    expect(result).toEqual({
      amount: -170000,
      currency: "UZS",
      category: "transport",
      description: "TRANSPORT TOLOV>TOS",
      date: Timestamp.fromDate(new Date(Date.UTC(2026, 6, 5, 10, 28))),
    });
  });

  it("parses an income notification (➕) as a positive amount", () => {
    const income = SAMPLE.replace("➖", "➕").replace("TRANSPORT TOLOV>TOS", "OYLIK MAOSH");
    const result = parseBankSms(income, "USD");

    expect(result?.amount).toBe(170000);
    expect(result?.category).toBe("other");
  });

  it("returns null when the timestamp line is missing", () => {
    const noTime = SAMPLE.split("\n")
      .filter((line) => !line.startsWith("🕓"))
      .join("\n");

    expect(parseBankSms(noTime, "USD")).toBeNull();
  });

  it("returns null for plain free text", () => {
    expect(parseBankSms("coffee 5 dollars", "USD")).toBeNull();
  });

  it("falls back to the default currency when no currency code is present", () => {
    const noCurrency = SAMPLE.replace(" UZS", "");
    const result = parseBankSms(noCurrency, "EUR");

    expect(result?.currency).toBe("EUR");
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd functions && npx jest test/lib/parseBankSms.test.ts`
Expected: FAIL with "Cannot find module '../../src/lib/parseBankSms'"

- [ ] **Step 3: Write the implementation**

Create `functions/src/lib/parseBankSms.ts`:

```ts
import { Timestamp } from "firebase-admin/firestore";
import type { Category } from "./categories";
import type { ParsedTransaction } from "./parseTransaction";

const SIGN_AMOUNT_RE = /(➖|➕)\s*([\d.,]+)\s*([A-Za-z]{3})?/;
const TIME_RE = /🕓\s*(\d{1,2}):(\d{2})\s+(\d{1,2})\.(\d{1,2})\.(\d{4})/;
const LOCATION_RE = /📍\s*(.+)/;

const CATEGORY_KEYWORDS: Array<[Category, string[]]> = [
  ["transport", ["TRANSPORT", "TAKSI", "YOL"]],
  ["food", ["MARKET", "OZIQ", "RESTORAN", "CAFE"]],
  ["shopping", ["DO'KON", "DOKON", "SAVDO", "SHOP"]],
  ["bills", ["KOMMUNAL", "INTERNET", "MOBIL"]],
  ["entertainment", ["KINO", "O'YIN", "OYIN"]],
  ["health", ["DORIXONA", "KLINIKA"]],
  ["transfer", ["O'TKAZMA", "OTKAZMA", "P2P"]],
];

function guessCategory(locationText: string): Category {
  const upper = locationText.toUpperCase();
  for (const [category, keywords] of CATEGORY_KEYWORDS) {
    if (keywords.some((keyword) => upper.includes(keyword))) {
      return category;
    }
  }
  return "other";
}

function parseAmount(raw: string): number {
  const normalized = raw.replace(/\./g, "").replace(",", ".");
  return Number.parseFloat(normalized);
}

export function parseBankSms(text: string, defaultCurrency: string): ParsedTransaction | null {
  const signMatch = text.match(SIGN_AMOUNT_RE);
  const timeMatch = text.match(TIME_RE);
  if (!signMatch || !timeMatch) {
    return null;
  }

  const [, sign, rawAmount, currencyCode] = signMatch;
  const amountValue = parseAmount(rawAmount);
  if (!Number.isFinite(amountValue) || amountValue <= 0) {
    return null;
  }

  const [, hourStr, minuteStr, dayStr, monthStr, yearStr] = timeMatch;
  const date = new Date(
    Date.UTC(Number(yearStr), Number(monthStr) - 1, Number(dayStr), Number(hourStr), Number(minuteStr))
  );
  if (Number.isNaN(date.getTime())) {
    return null;
  }

  const locationMatch = text.match(LOCATION_RE);
  const description = locationMatch ? locationMatch[1].trim() : "Bank transaction";
  const category = guessCategory(description);
  const isExpense = sign === "➖";
  const amount = Math.round(amountValue * 100) * (isExpense ? -1 : 1);

  return {
    amount,
    currency: (currencyCode ?? defaultCurrency).toUpperCase(),
    category,
    description,
    date: Timestamp.fromDate(date),
  };
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd functions && npx jest test/lib/parseBankSms.test.ts`
Expected: PASS (5 tests)

- [ ] **Step 5: Commit**

```bash
git add functions/src/lib/parseBankSms.ts functions/test/lib/parseBankSms.test.ts
git commit -m "feat: add deterministic parser for forwarded bank SMS notifications"
```

---

### Task 2: Wire the bank SMS parser into the bot

**Files:**
- Modify: `functions/src/bot.ts:15` (import), `functions/src/bot.ts:177` (call site)
- Modify: `functions/test/bot.test.ts` (insert new describe block after the `"free-text messages"` block, i.e. after its closing `});` on line 177)

**Interfaces:**
- Consumes: `parseBankSms` from Task 1.
- Produces: nothing new — behavior only.

- [ ] **Step 1: Write the failing test**

In `functions/test/bot.test.ts`, insert this new block immediately after the `describe("free-text messages", ...)` block's closing `});` (after line 177), before `describe("/undo", ...)`:

```ts
describe("forwarded bank SMS", () => {
  function todayDDMMYYYY(): string {
    const now = new Date();
    const day = String(now.getUTCDate()).padStart(2, "0");
    const month = String(now.getUTCMonth() + 1).padStart(2, "0");
    return `${day}.${month}.${now.getUTCFullYear()}`;
  }

  function bankSmsMessage(): string {
    return [
      "💸 To'lov",
      "➖ 1.700,00 UZS",
      "📍 TRANSPORT TOLOV>TOS",
      "💳 HUMOCARD *5958",
      `🕓 10:28 ${todayDDMMYYYY()}`,
      "💰 3.196.885,92 UZS",
    ].join("\n");
  }

  it("logs a transaction parsed deterministically, without calling the AI parser", async () => {
    const bot = newBot();
    await runUpdate(bot, "/start", 701, 1);
    const replies = await runUpdate(bot, bankSmsMessage(), 701, 2);

    expect(replies).toEqual(["✅ Logged: -1700.00 UZS · Transport · Today"]);
    expect(mockedParseTransaction).not.toHaveBeenCalled();

    const db = getFirestore();
    const snap = await db.collection("transactions").where("userId", "!=", "").get();
    expect(snap.docs[0].data().source).toBe("telegram_freetext");
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `cd functions && npx jest test/bot.test.ts -t "forwarded bank SMS"`
Expected: FAIL — reply is `["Couldn't understand that. Try /add <amount> <category> [note] instead."]` because `parseTransaction` is mocked to resolve `undefined` by default and the bank SMS text isn't yet routed to `parseBankSms`.

- [ ] **Step 3: Wire in the parser**

In `functions/src/bot.ts`, add the import next to the existing `parseTransaction` import (around line 15):

```ts
import { parseBankSms } from "./lib/parseBankSms";
import { parseTransaction } from "./lib/parseTransaction";
```

Then change the call site inside `bot.on("message:text", ...)` (around line 177) from:

```ts
    const parsed = await parseTransaction(anthropicApiKey, text, user.currency);
```

to:

```ts
    const parsed = parseBankSms(text, user.currency) ?? (await parseTransaction(anthropicApiKey, text, user.currency));
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `cd functions && npx jest test/bot.test.ts`
Expected: PASS (all tests in the file, including the new one and the untouched existing "free-text messages" tests)

- [ ] **Step 5: Commit**

```bash
git add functions/src/bot.ts functions/test/bot.test.ts
git commit -m "feat: try the deterministic bank SMS parser before the AI parser"
```

---

### Task 3: Web analytics aggregation module

**Files:**
- Create: `web/src/analytics.ts`
- Test: `web/src/analytics.test.ts`
- Modify: `web/package.json` (add `vitest` devDependency and `test` script)

**Interfaces:**
- Consumes: `Transaction` from `web/src/types.ts`, `Category` from `web/src/categories.ts`.
- Produces: `Period` type, `filterByPeriod`, `groupExpensesByCategory`, `CategoryTotal`, `bucketTrend`, `TrendBucket`, `categoryColorVar` — all consumed by Task 6 (`Analytics.vue`).

- [ ] **Step 1: Install vitest**

Run: `cd web && npm install --save-dev vitest`

Then add a `test` script to `web/package.json` (alongside the existing `dev`/`build`/`preview` scripts):

```json
    "test": "vitest run",
```

- [ ] **Step 2: Write the failing tests**

Create `web/src/analytics.test.ts`:

```ts
import { Timestamp } from "firebase/firestore";
import { describe, expect, it } from "vitest";
import { bucketTrend, filterByPeriod, groupExpensesByCategory } from "./analytics";
import type { Transaction } from "./types";

function tx(overrides: Partial<Transaction>): Transaction {
  return {
    id: "id",
    userId: "user",
    amount: -1000,
    currency: "USD",
    category: "food",
    description: "",
    source: "telegram_command",
    date: Timestamp.fromDate(new Date("2026-07-01T00:00:00Z")),
    createdAt: Timestamp.fromDate(new Date("2026-07-01T00:00:00Z")),
    ...overrides,
  };
}

describe("filterByPeriod", () => {
  const now = new Date("2026-07-15T00:00:00Z");

  it("keeps only this month's transactions for 'month'", () => {
    const transactions = [
      tx({ id: "a", date: Timestamp.fromDate(new Date("2026-07-01T00:00:00Z")) }),
      tx({ id: "b", date: Timestamp.fromDate(new Date("2026-06-30T00:00:00Z")) }),
    ];
    expect(filterByPeriod(transactions, "month", now).map((t) => t.id)).toEqual(["a"]);
  });

  it("keeps the trailing 3 months for '3months'", () => {
    const transactions = [
      tx({ id: "a", date: Timestamp.fromDate(new Date("2026-05-01T00:00:00Z")) }),
      tx({ id: "b", date: Timestamp.fromDate(new Date("2026-04-30T00:00:00Z")) }),
    ];
    expect(filterByPeriod(transactions, "3months", now).map((t) => t.id)).toEqual(["a"]);
  });

  it("returns everything for 'all'", () => {
    const transactions = [
      tx({ id: "a" }),
      tx({ id: "b", date: Timestamp.fromDate(new Date("2020-01-01T00:00:00Z")) }),
    ];
    expect(filterByPeriod(transactions, "all", now)).toHaveLength(2);
  });
});

describe("groupExpensesByCategory", () => {
  it("sums expenses per category and excludes income", () => {
    const transactions = [
      tx({ category: "food", amount: -500 }),
      tx({ category: "food", amount: -300 }),
      tx({ category: "transport", amount: -200 }),
      tx({ category: "salary", amount: 200000 }),
    ];
    expect(groupExpensesByCategory(transactions)).toEqual([
      { category: "food", amount: 800 },
      { category: "transport", amount: 200 },
    ]);
  });

  it("collapses categories beyond maxSlices into 'other'", () => {
    const transactions = [
      tx({ category: "food", amount: -500 }),
      tx({ category: "transport", amount: -400 }),
      tx({ category: "bills", amount: -300 }),
      tx({ category: "health", amount: -200 }),
      tx({ category: "entertainment", amount: -100 }),
      tx({ category: "shopping", amount: -50 }),
    ];
    expect(groupExpensesByCategory(transactions, 3)).toEqual([
      { category: "food", amount: 500 },
      { category: "transport", amount: 400 },
      { category: "other", amount: 650 },
    ]);
  });

  it("merges overflow into an existing 'other' category instead of duplicating it", () => {
    const transactions = [
      tx({ category: "food", amount: -500 }),
      tx({ category: "other", amount: -400 }),
      tx({ category: "bills", amount: -300 }),
      tx({ category: "health", amount: -200 }),
    ];
    expect(groupExpensesByCategory(transactions, 3)).toEqual([
      { category: "food", amount: 500 },
      { category: "other", amount: 900 },
    ]);
  });
});

describe("bucketTrend", () => {
  it("buckets by day for the 'month' period", () => {
    const transactions = [
      tx({ amount: -100, date: Timestamp.fromDate(new Date("2026-07-01T08:00:00Z")) }),
      tx({ amount: 500, date: Timestamp.fromDate(new Date("2026-07-01T20:00:00Z")) }),
      tx({ amount: -200, date: Timestamp.fromDate(new Date("2026-07-02T08:00:00Z")) }),
    ];
    expect(bucketTrend(transactions, "month")).toEqual([
      { key: "2026-07-01", label: "Jul 1", income: 500, expense: 100 },
      { key: "2026-07-02", label: "Jul 2", income: 0, expense: 200 },
    ]);
  });

  it("buckets by month for the 'all' period", () => {
    const transactions = [
      tx({ amount: -100, date: Timestamp.fromDate(new Date("2026-05-15T00:00:00Z")) }),
      tx({ amount: -50, date: Timestamp.fromDate(new Date("2026-07-01T00:00:00Z")) }),
    ];
    expect(bucketTrend(transactions, "all")).toEqual([
      { key: "2026-05", label: "May 2026", income: 0, expense: 100 },
      { key: "2026-07", label: "Jul 2026", income: 0, expense: 50 },
    ]);
  });
});
```

- [ ] **Step 3: Run tests to verify they fail**

Run: `cd web && npx vitest run src/analytics.test.ts`
Expected: FAIL with "Cannot find module './analytics'"

- [ ] **Step 4: Write the implementation**

Create `web/src/analytics.ts`:

```ts
import type { Category } from "./categories";
import type { Transaction } from "./types";

export type Period = "month" | "3months" | "all";

export function periodStart(period: Period, now: Date): Date | null {
  if (period === "all") {
    return null;
  }
  const start = new Date(now);
  start.setUTCHours(0, 0, 0, 0);
  start.setUTCDate(1);
  if (period === "3months") {
    start.setUTCMonth(start.getUTCMonth() - 2);
  }
  return start;
}

export function filterByPeriod(
  transactions: Transaction[],
  period: Period,
  now: Date = new Date()
): Transaction[] {
  const start = periodStart(period, now);
  if (!start) {
    return transactions;
  }
  return transactions.filter((t) => t.date.toDate() >= start);
}

export interface CategoryTotal {
  category: string;
  amount: number;
}

export function groupExpensesByCategory(transactions: Transaction[], maxSlices = 5): CategoryTotal[] {
  const totals = new Map<string, number>();
  for (const t of transactions) {
    if (t.amount >= 0) {
      continue;
    }
    totals.set(t.category, (totals.get(t.category) ?? 0) + Math.abs(t.amount));
  }

  const sorted = [...totals.entries()]
    .map(([category, amount]) => ({ category, amount }))
    .sort((a, b) => b.amount - a.amount);

  if (sorted.length <= maxSlices) {
    return sorted;
  }

  const top = sorted.slice(0, maxSlices - 1);
  const overflowTotal = sorted.slice(maxSlices - 1).reduce((sum, c) => sum + c.amount, 0);
  const existingOther = top.find((c) => c.category === "other");
  if (existingOther) {
    existingOther.amount += overflowTotal;
    return top;
  }
  return [...top, { category: "other", amount: overflowTotal }];
}

export interface TrendBucket {
  key: string;
  label: string;
  income: number;
  expense: number;
}

type Granularity = "day" | "week" | "month";

function granularityForPeriod(period: Period): Granularity {
  if (period === "month") return "day";
  if (period === "3months") return "week";
  return "month";
}

function bucketKey(date: Date, granularity: Granularity): string {
  if (granularity === "day") {
    return date.toISOString().slice(0, 10);
  }
  if (granularity === "month") {
    return date.toISOString().slice(0, 7);
  }
  const weekStart = new Date(date);
  const isoDay = (weekStart.getUTCDay() + 6) % 7;
  weekStart.setUTCDate(weekStart.getUTCDate() - isoDay);
  return weekStart.toISOString().slice(0, 10);
}

function bucketLabel(key: string, granularity: Granularity): string {
  if (granularity === "month") {
    const [year, month] = key.split("-").map(Number);
    return new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString("en-US", {
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    });
  }
  return new Date(`${key}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

export function bucketTrend(transactions: Transaction[], period: Period): TrendBucket[] {
  const granularity = granularityForPeriod(period);
  const buckets = new Map<string, { income: number; expense: number }>();

  for (const t of transactions) {
    const key = bucketKey(t.date.toDate(), granularity);
    const bucket = buckets.get(key) ?? { income: 0, expense: 0 };
    if (t.amount >= 0) {
      bucket.income += t.amount;
    } else {
      bucket.expense += Math.abs(t.amount);
    }
    buckets.set(key, bucket);
  }

  return [...buckets.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([key, totals]) => ({ key, label: bucketLabel(key, granularity), ...totals }));
}

const CATEGORY_COLOR_VARS: Record<Category, string> = {
  food: "--chart-food",
  transport: "--chart-transport",
  shopping: "--chart-shopping",
  bills: "--chart-bills",
  entertainment: "--chart-entertainment",
  health: "--chart-health",
  salary: "--chart-salary",
  transfer: "--chart-transfer",
  other: "--chart-other",
};

export function categoryColorVar(category: string): string {
  return CATEGORY_COLOR_VARS[category as Category] ?? CATEGORY_COLOR_VARS.other;
}
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `cd web && npx vitest run src/analytics.test.ts`
Expected: PASS (9 tests)

- [ ] **Step 6: Commit**

```bash
git add web/package.json web/package-lock.json web/src/analytics.ts web/src/analytics.test.ts
git commit -m "feat: add vitest and pure aggregation functions for the analytics tab"
```

---

### Task 4: Shared transactions store

**Files:**
- Create: `web/src/stores/transactions.ts`
- Modify: `web/src/components/TransactionList.vue` (replace its own `onSnapshot` subscription with the store)

**Interfaces:**
- Consumes: `Transaction` from `web/src/types.ts`, `db` from `web/src/firebase.ts`.
- Produces: `useTransactionsStore()` with state `{ transactions: Transaction[], loading: boolean }` and actions `subscribe(userId: string): void`, `unsubscribeAll(): void` — consumed by Task 6 (`Analytics.vue`) and Task 7 (`DashboardView.vue`).

- [ ] **Step 1: Create the store**

Create `web/src/stores/transactions.ts`:

```ts
import { defineStore } from "pinia";
import { collection, onSnapshot, orderBy, query, where, type Unsubscribe } from "firebase/firestore";
import { db } from "../firebase";
import type { Transaction } from "../types";

interface TransactionsState {
  transactions: Transaction[];
  loading: boolean;
  unsubscribe: Unsubscribe | null;
}

export const useTransactionsStore = defineStore("transactions", {
  state: (): TransactionsState => ({
    transactions: [],
    loading: true,
    unsubscribe: null,
  }),
  actions: {
    subscribe(userId: string): void {
      if (this.unsubscribe) {
        return;
      }
      const q = query(collection(db, "transactions"), where("userId", "==", userId), orderBy("date", "desc"));
      this.loading = true;
      this.unsubscribe = onSnapshot(q, (snap) => {
        this.transactions = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Transaction);
        this.loading = false;
      });
    },
    unsubscribeAll(): void {
      this.unsubscribe?.();
      this.unsubscribe = null;
      this.transactions = [];
      this.loading = true;
    },
  },
});
```

- [ ] **Step 2: Refactor TransactionList.vue to use the store**

Replace the full contents of `web/src/components/TransactionList.vue`'s `<script setup>` block with:

```vue
<script setup lang="ts">
import { ref } from "vue";
import { deleteDoc, doc, updateDoc } from "firebase/firestore";
import { db } from "../firebase";
import { useTransactionsStore } from "../stores/transactions";
import { CATEGORIES } from "../categories";
import { capitalize, formatAmount, formatDate } from "../format";
import type { Transaction } from "../types";

const transactionsStore = useTransactionsStore();

const editingId = ref<string | null>(null);
const editCategory = ref("");
const editDescription = ref("");

function startEdit(transaction: Transaction) {
  editingId.value = transaction.id;
  editCategory.value = transaction.category;
  editDescription.value = transaction.description;
}

function cancelEdit() {
  editingId.value = null;
}

async function saveEdit(id: string) {
  await updateDoc(doc(db, "transactions", id), {
    category: editCategory.value,
    description: editDescription.value,
  });
  editingId.value = null;
}

async function remove(id: string) {
  if (!confirm("Delete this transaction?")) {
    return;
  }
  await deleteDoc(doc(db, "transactions", id));
}
</script>
```

Replace the `<template>` block with (only the `<p>`/`<table>` source changed — the surrounding structure and `<style scoped>` block are unchanged):

```vue
<template>
  <div class="card list">
    <p v-if="transactionsStore.loading" class="empty">Loading transactions…</p>
    <p v-else-if="transactionsStore.transactions.length === 0" class="empty">No transactions yet.</p>
    <table v-else>
      <thead>
        <tr>
          <th>Date</th>
          <th>Category</th>
          <th>Description</th>
          <th>Amount</th>
          <th></th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="t in transactionsStore.transactions" :key="t.id">
          <template v-if="editingId === t.id">
            <td>{{ formatDate(t.date) }}</td>
            <td>
              <select v-model="editCategory">
                <option v-for="c in CATEGORIES" :key="c" :value="c">{{ capitalize(c) }}</option>
              </select>
            </td>
            <td><input v-model="editDescription" type="text" /></td>
            <td :class="{ income: t.amount > 0, expense: t.amount < 0 }">{{ formatAmount(t) }}</td>
            <td class="actions">
              <button type="button" class="btn-ghost" @click="saveEdit(t.id)">Save</button>
              <button type="button" class="btn-ghost" @click="cancelEdit">Cancel</button>
            </td>
          </template>
          <template v-else>
            <td>{{ formatDate(t.date) }}</td>
            <td><span class="badge">{{ capitalize(t.category) }}</span></td>
            <td>{{ t.description }}</td>
            <td :class="{ income: t.amount > 0, expense: t.amount < 0 }">{{ formatAmount(t) }}</td>
            <td class="actions">
              <button type="button" class="btn-ghost" @click="startEdit(t)">Edit</button>
              <button type="button" class="btn-danger-ghost" @click="remove(t.id)">Delete</button>
            </td>
          </template>
        </tr>
      </tbody>
    </table>
  </div>
</template>
```

Note the `userId` prop is removed entirely — `TransactionList.vue` no longer takes any props, since the store (subscribed once in `DashboardView.vue` in Task 7) now owns the Firestore query.

- [ ] **Step 3: Type-check**

Run: `cd web && npx vue-tsc -b --noEmit`
Expected: no errors. (This will currently also try to check `Analytics.vue` and the tab-switcher changes to `DashboardView.vue` from later tasks — if run before Task 6/7 exist, it should still pass since only `TransactionList.vue` changed so far. If `DashboardView.vue` still passes `:user-id="..."` to `TransactionList` at this point, remove that binding now too, since the prop no longer exists.)

- [ ] **Step 4: Commit**

```bash
git add web/src/stores/transactions.ts web/src/components/TransactionList.vue web/src/views/DashboardView.vue
git commit -m "refactor: centralize the transactions Firestore subscription in a Pinia store"
```

---

### Task 5: Chart and tab-switcher design tokens

**Files:**
- Modify: `web/src/style.css`

**Interfaces:**
- Produces: CSS custom properties `--chart-food`, `--chart-transport`, `--chart-shopping`, `--chart-bills`, `--chart-entertainment`, `--chart-health`, `--chart-salary`, `--chart-transfer`, `--chart-other` (light values in `:root`, dark values in the existing `@media (prefers-color-scheme: dark)` block), and `.tabs`/`.tab`/`.tab.active` classes — consumed by Task 6 and Task 7.

- [ ] **Step 1: Add the chart color tokens**

In `web/src/style.css`, inside the existing `:root { ... }` block, immediately after the `--danger-soft: #fbe9e9;` line, add:

```css
  --chart-food: #2a78d6;
  --chart-transport: #1baf7a;
  --chart-shopping: #eda100;
  --chart-bills: #008300;
  --chart-entertainment: #4a3aa7;
  --chart-health: #e34948;
  --chart-salary: #e87ba4;
  --chart-transfer: #eb6834;
  --chart-other: #898781;
```

Inside the existing `@media (prefers-color-scheme: dark) { :root { ... } }` block, immediately after the `--danger-soft: #2e1a1a;` line, add:

```css
    --chart-food: #3987e5;
    --chart-transport: #199e70;
    --chart-shopping: #c98500;
    --chart-bills: #008300;
    --chart-entertainment: #9085e9;
    --chart-health: #e66767;
    --chart-salary: #d55181;
    --chart-transfer: #d95926;
    --chart-other: #898781;
```

These are a colorblind-validated 8-hue categorical set (plus a neutral "other") — see `docs/superpowers/specs/2026-07-07-bank-sms-parsing-and-analytics-tab-design.md` for the validation run. Each category always renders in the same color everywhere the app shows it.

- [ ] **Step 2: Add the tab switcher classes**

At the end of `web/src/style.css` (after the existing `.badge` block), add:

```css
.tabs {
  display: inline-flex;
  gap: 0.25rem;
  background: var(--surface-hover);
  border-radius: 999px;
  padding: 0.25rem;
}

.tab {
  padding: 0.4rem 0.9rem;
  border-radius: 999px;
  font-weight: 600;
  font-size: 0.85rem;
  color: var(--text-muted);
  background: transparent;
}

.tab.active {
  background: var(--surface);
  color: var(--text);
  box-shadow: var(--shadow);
}
```

- [ ] **Step 3: Commit**

```bash
git add web/src/style.css
git commit -m "style: add chart categorical color tokens and tab switcher classes"
```

---

### Task 6: Analytics component

**Files:**
- Create: `web/src/components/Analytics.vue`
- Modify: `web/package.json` (no new dependency — `chart.js`/`vue-chartjs` are already installed and currently unused)

**Interfaces:**
- Consumes: `useTransactionsStore` (Task 4), `filterByPeriod`/`groupExpensesByCategory`/`bucketTrend`/`categoryColorVar`/`Period` (Task 3), `formatAmount`/`capitalize` (`web/src/format.ts`), `.tabs`/`.tab`/`--chart-*` (Task 5).
- Produces: `Analytics.vue` component with no props — consumed by Task 7.

- [ ] **Step 1: Create the component**

Create `web/src/components/Analytics.vue`:

```vue
<script setup lang="ts">
import { computed, ref } from "vue";
import { Bar, Doughnut } from "vue-chartjs";
import {
  ArcElement,
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Legend,
  LinearScale,
  Tooltip,
} from "chart.js";
import { useTransactionsStore } from "../stores/transactions";
import { capitalize, formatAmount } from "../format";
import { bucketTrend, categoryColorVar, filterByPeriod, groupExpensesByCategory, type Period } from "../analytics";

ChartJS.register(ArcElement, BarElement, CategoryScale, LinearScale, Legend, Tooltip);

const PERIODS: Array<{ value: Period; label: string }> = [
  { value: "month", label: "Month" },
  { value: "3months", label: "3mo" },
  { value: "all", label: "All" },
];

const transactionsStore = useTransactionsStore();
const period = ref<Period>("month");

function cssVar(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

const filtered = computed(() => filterByPeriod(transactionsStore.transactions, period.value));
const currency = computed(() => filtered.value[0]?.currency ?? "USD");

const incomeTotal = computed(() =>
  filtered.value.filter((t) => t.amount > 0).reduce((sum, t) => sum + t.amount, 0)
);
const expenseTotal = computed(() =>
  filtered.value.filter((t) => t.amount < 0).reduce((sum, t) => sum + t.amount, 0)
);
const netTotal = computed(() => incomeTotal.value + expenseTotal.value);

const categoryTotals = computed(() => groupExpensesByCategory(filtered.value));
const totalExpense = computed(() => categoryTotals.value.reduce((sum, c) => sum + c.amount, 0));
const trendBuckets = computed(() => bucketTrend(filtered.value, period.value));

const donutData = computed(() => ({
  labels: categoryTotals.value.map((c) => capitalize(c.category)),
  datasets: [
    {
      data: categoryTotals.value.map((c) => c.amount / 100),
      backgroundColor: categoryTotals.value.map((c) => cssVar(categoryColorVar(c.category))),
      borderWidth: 0,
    },
  ],
}));

const donutOptions = computed(() => ({
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: { display: false },
    tooltip: {
      callbacks: {
        label: (ctx: any) => `${ctx.label}: ${ctx.parsed.toFixed(2)} ${currency.value}`,
      },
    },
  },
}));

const trendData = computed(() => ({
  labels: trendBuckets.value.map((b) => b.label),
  datasets: [
    {
      label: "Income",
      data: trendBuckets.value.map((b) => b.income / 100),
      backgroundColor: cssVar("--income"),
      borderRadius: 4,
    },
    {
      label: "Expense",
      data: trendBuckets.value.map((b) => b.expense / 100),
      backgroundColor: cssVar("--expense"),
      borderRadius: 4,
    },
  ],
}));

const trendOptions = computed(() => ({
  responsive: true,
  maintainAspectRatio: false,
  scales: { y: { beginAtZero: true } },
  plugins: {
    legend: { position: "bottom" as const },
    tooltip: {
      callbacks: {
        label: (ctx: any) => `${ctx.dataset.label}: ${ctx.parsed.y.toFixed(2)} ${currency.value}`,
      },
    },
  },
}));
</script>

<template>
  <div class="analytics">
    <div class="tabs period-tabs">
      <button
        v-for="p in PERIODS"
        :key="p.value"
        type="button"
        class="tab"
        :class="{ active: period === p.value }"
        @click="period = p.value"
      >
        {{ p.label }}
      </button>
    </div>

    <div v-if="!transactionsStore.loading && filtered.length === 0" class="card empty-state">
      <p>No transactions in this period.</p>
    </div>

    <template v-else>
      <div class="stat-row">
        <div class="card stat-tile income">
          <div class="label">Income</div>
          <div class="value">{{ formatAmount({ amount: incomeTotal, currency }) }}</div>
        </div>
        <div class="card stat-tile expense">
          <div class="label">Expenses</div>
          <div class="value">{{ formatAmount({ amount: expenseTotal, currency }) }}</div>
        </div>
        <div class="card stat-tile">
          <div class="label">Net</div>
          <div class="value">{{ formatAmount({ amount: netTotal, currency }) }}</div>
        </div>
      </div>

      <div class="card chart-card">
        <h3>By category</h3>
        <div v-if="categoryTotals.length === 0" class="empty-state">
          <p>No expenses in this period.</p>
        </div>
        <div v-else class="donut-row">
          <div class="donut-chart">
            <Doughnut :data="donutData" :options="donutOptions" />
          </div>
          <ul class="legend">
            <li v-for="c in categoryTotals" :key="c.category">
              <span class="dot" :style="{ background: cssVar(categoryColorVar(c.category)) }"></span>
              {{ capitalize(c.category) }} — {{ Math.round((c.amount / totalExpense) * 100) }}%
            </li>
          </ul>
        </div>
      </div>

      <div class="card chart-card">
        <h3>Income vs. expense</h3>
        <div class="trend-chart">
          <Bar :data="trendData" :options="trendOptions" />
        </div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.analytics {
  margin-top: 1.5rem;
}

.period-tabs {
  margin-bottom: 1rem;
}

.stat-row {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 0.75rem;
  margin-bottom: 1rem;
}

.stat-tile {
  padding: 0.9rem 1rem;
}

.stat-tile .label {
  font-size: 0.7rem;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--text-muted);
  font-weight: 700;
}

.stat-tile .value {
  font-size: 1.25rem;
  font-weight: 700;
  margin-top: 0.15rem;
}

.stat-tile.income .value {
  color: var(--income);
}

.stat-tile.expense .value {
  color: var(--expense);
}

.chart-card {
  padding: 1.25rem;
  margin-bottom: 1rem;
}

.chart-card h3 {
  margin: 0 0 0.75rem;
  font-size: 0.9rem;
}

.donut-row {
  display: flex;
  align-items: center;
  gap: 1.5rem;
}

.donut-chart {
  width: 140px;
  height: 140px;
  flex-shrink: 0;
}

.trend-chart {
  height: 220px;
}

.legend {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  font-size: 0.85rem;
  color: var(--text);
}

.legend .dot {
  display: inline-block;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  margin-right: 0.4rem;
}

.empty-state {
  padding: 1.5rem;
  text-align: center;
  color: var(--text-muted);
}
</style>
```

- [ ] **Step 2: Type-check**

Run: `cd web && npx vue-tsc -b --noEmit`
Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add web/src/components/Analytics.vue
git commit -m "feat: add Analytics component with category donut and income/expense trend charts"
```

---

### Task 7: Dashboard tab switcher

**Files:**
- Modify: `web/src/views/DashboardView.vue`

**Interfaces:**
- Consumes: `useTransactionsStore` (Task 4), `TransactionList.vue` (Task 4, no props), `Analytics.vue` (Task 6, no props), `.tabs`/`.tab` (Task 5).
- Produces: nothing new — this is the final integration point.

- [ ] **Step 1: Replace DashboardView.vue**

Replace the full contents of `web/src/views/DashboardView.vue` with:

```vue
<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from "vue";
import { useRouter } from "vue-router";
import { useAuthStore } from "../stores/auth";
import { useAccountStore } from "../stores/account";
import { useTransactionsStore } from "../stores/transactions";
import TransactionList from "../components/TransactionList.vue";
import Analytics from "../components/Analytics.vue";

const router = useRouter();
const authStore = useAuthStore();
const accountStore = useAccountStore();
const transactionsStore = useTransactionsStore();

const linkCode = ref("");
const activeTab = ref<"transactions" | "analytics">("transactions");

onMounted(() => {
  accountStore.checkLink();
});

watch(
  () => accountStore.linkedUserId,
  (userId) => {
    if (userId) {
      transactionsStore.subscribe(userId);
    }
  },
  { immediate: true }
);

onUnmounted(() => {
  transactionsStore.unsubscribeAll();
});

async function submitLinkCode() {
  await accountStore.linkAccount(linkCode.value.trim());
  linkCode.value = "";
}

async function handleSignOut() {
  await authStore.signOut();
  await router.push({ name: "login" });
}
</script>

<template>
  <main class="dashboard">
    <header>
      <h1>Dashboard</h1>
      <div class="account">
        <span class="badge">{{ authStore.user?.email }}</span>
        <button type="button" class="btn btn-secondary" @click="handleSignOut">Sign out</button>
      </div>
    </header>

    <section v-if="!accountStore.checked">
      <p>Loading…</p>
    </section>

    <section v-else-if="!accountStore.linkedUserId" class="card link">
      <h2>Link your Telegram account</h2>
      <p>Send <code>/link</code> to the bot to get a one-time code, then enter it below.</p>
      <form @submit.prevent="submitLinkCode">
        <input v-model="linkCode" type="text" inputmode="numeric" placeholder="123456" maxlength="6" required />
        <button type="submit" class="btn btn-primary" :disabled="accountStore.linking">Link account</button>
      </form>
      <p v-if="accountStore.linkError" class="error">{{ accountStore.linkError }}</p>
    </section>

    <section v-else>
      <div class="tabs">
        <button
          type="button"
          class="tab"
          :class="{ active: activeTab === 'transactions' }"
          @click="activeTab = 'transactions'"
        >
          Transactions
        </button>
        <button
          type="button"
          class="tab"
          :class="{ active: activeTab === 'analytics' }"
          @click="activeTab = 'analytics'"
        >
          Analytics
        </button>
      </div>

      <TransactionList v-if="activeTab === 'transactions'" />
      <Analytics v-else />
    </section>
  </main>
</template>

<style scoped>
.dashboard {
  max-width: 800px;
  margin: 2rem auto;
  padding: 0 1rem;
}

header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 1.5rem;
}

.account {
  display: flex;
  align-items: center;
  gap: 0.75rem;
}

.link {
  padding: 1.75rem;
}

.link form {
  display: flex;
  gap: 0.5rem;
  margin-top: 1rem;
}

.error {
  margin: 0.5rem 0 0;
  font-size: 0.85rem;
  color: var(--danger);
}
</style>
```

- [ ] **Step 2: Type-check and build**

Run: `cd web && npx vue-tsc -b --noEmit && npx vite build`
Expected: both succeed with no errors.

- [ ] **Step 3: Manual verification in a browser**

Run: `cd web && npm run dev`

Open the dev server URL, sign in, link (or use an already-linked) Telegram account, and confirm:
- The "Transactions"/"Analytics" tab switcher appears once linked.
- "Transactions" shows the existing ledger unchanged.
- "Analytics" shows three stat tiles, a category donut with a legend, and an income/expense bar chart, and switching Month/3mo/All time updates all three.
- With zero transactions in a period, the "No transactions in this period" empty state appears instead of blank charts.
- Toggle OS light/dark mode and confirm chart colors switch along with the rest of the UI.

- [ ] **Step 4: Commit**

```bash
git add web/src/views/DashboardView.vue
git commit -m "feat: add Transactions/Analytics tab switcher to the dashboard"
```

## Self-Review Notes

- **Spec coverage:** Part 1 (parser, detection, sign/amount/currency/date/category extraction, bot wiring, tests) → Tasks 1–2. Part 2 (shared store, tab switcher, period switcher, stat tiles, donut with top-5 collapse, trend chart with day/week/month bucketing, empty states, chart coloring from tokens, aggregation unit tests) → Tasks 3–7.
- **Deviation from the spec's wording:** the spec's Analytics component sketch mentioned keeping a `userId` prop "for symmetry" with `TransactionList`. Since neither component ends up needing it once the store owns the subscription, both ship with no props at all — avoids dead, unused props per the project's no-unused-code convention.
- **Type consistency checked:** `parseBankSms` returns the exact `ParsedTransaction` shape from `parseTransaction.ts` (Task 1↔2). `useTransactionsStore`'s `transactions`/`loading` field names match their usage in both `TransactionList.vue` and `Analytics.vue` (Task 4↔6↔7). `Period` values (`"month" | "3months" | "all"`) are identical across `analytics.ts` and `Analytics.vue` (Task 3↔6).