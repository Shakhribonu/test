# Bank SMS Forwarding + Web Analytics Tab

## Context

Two related gaps surfaced while polishing the web dashboard:

1. Forwarding a bank payment notification (e.g. a Humo/Uzcard card SMS) to the bot fails today — investigation traced this to the Anthropic account backing `ANTHROPIC_API_KEY` being out of credits, not a code defect. Every free-text/forwarded message currently returns "Couldn't understand that." Fixing the billing issue is outside this repo's scope, but relying solely on a paid LLM call for a well-known, structured message format is fragile — this spec adds a deterministic fallback.
2. The web dashboard shows a raw transaction list only. There's no way to see spending broken down by category or trended over time, despite `chart.js`/`vue-chartjs` already being installed and unused.

## Decisions Carried Into This Slice

- Deterministic parser output reuses the existing `"telegram_freetext"` `TransactionSource` — no new enum value.
- The period switcher (This month / 3mo / All time) applies to the Analytics tab only; the Transactions tab always shows the full ledger.
- Category guesses from the SMS parser are best-effort; users can always correct them via the transaction list's existing inline edit.

## Part 1: Deterministic Bank SMS Parser

### Format

The target format is emoji-line-tagged, used by multiple Uzbek bank notification templates:

```
💸 To'lov
➖ 1.700,00 UZS
📍 TRANSPORT TOLOV>TOS
💳 HUMOCARD *5958
🕓 10:28 05.07.2026
💰 3.196.885,92 UZS
```

Lines, in order: transaction label (`💸`), signed amount (`➖`/`➕`), location/purpose (`📍`), card (`💳`), timestamp (`🕓`), balance after (`💰`). Not every line is guaranteed present or in this exact order across bank variants, so the parser keys off individual emoji markers rather than positional line numbers.

### `functions/src/lib/parseBankSms.ts`

New module, exporting `parseBankSms(text: string, defaultCurrency: string): ParsedTransaction | null` (same `ParsedTransaction` shape already returned by `parseTransaction.ts`, so both are drop-in interchangeable at the call site).

Logic:

1. **Format detection**: split into lines, look for one line matching a sign marker (`➖` or `➕`) followed by a number and currency code, AND one line matching the timestamp pattern (`HH:MM DD.MM.YYYY`). If either is missing, return `null` immediately — this is the signal that it's not this format, and the caller should fall through to the AI parser.
2. **Sign & amount**: from the `➖`/`➕` line. `➖` → expense, `➕` → income. Amount text uses `.` as thousands separator and `,` as decimal separator (e.g. `1.700,00` → `1700.00`); strip all `.` then replace the trailing `,` with `.` before `parseFloat`.
3. **Currency**: the 3-letter code trailing the amount on that same line (`UZS`, `USD`, etc.), uppercased. Falls back to `defaultCurrency` if no code is found on the line.
4. **Date**: from the `🕓` line, format `HH:MM DD.MM.YYYY`. Parsed manually (not `Date.parse`, which doesn't reliably handle `DD.MM.YYYY`) into a `Date`, then wrapped in `Timestamp.fromDate`.
5. **Category**: from the `📍` line, matched case-insensitively against a small keyword table:
   - `transport` ← `TRANSPORT`, `TAKSI`, `YOL`
   - `food` ← `MARKET`, `OZIQ`, `RESTORAN`, `CAFE`
   - `shopping` ← `DO'KON`, `SAVDO`, `SHOP`
   - `bills` ← `KOMMUNAL`, `INTERNET`, `MOBIL`
   - `entertainment` ← `KINO`, `O'YIN`
   - `health` ← `DORIXONA`, `KLINIKA`
   - `transfer` ← `O'TKAZMA`, `P2P`
   - No match → `"other"`.
6. **Description**: the raw `📍` line text (trimmed of the emoji), used as-is — it's already a short merchant/purpose string.
7. `💳` (card) and `💰` (balance) lines are read but not stored on the transaction; no schema change needed for them.

Amount/date validation mirrors `parseTransaction.ts` (`NaN` amount, unparseable date → return `null`, falling through to the AI parser rather than logging a broken transaction).

### Call site: `functions/src/bot.ts`

In the `message:text` handler (~line 157), before the existing `parseTransaction()` call:

```ts
const parsed = parseBankSms(text, user.currency) ?? (await parseTransaction(anthropicApiKey, text, user.currency));
```

Everything downstream (`createTransaction`, confirmation reply, rate limiting, "Couldn't understand that" fallback) is unchanged. Rate limiting (`checkRateLimit`) still runs before this, applying equally to both parse paths — the deterministic path is cheap, but keeping one rate-limit gate avoids a separate code path for abuse control.

### Testing

New `functions/test/parseBankSms.test.ts`:
- The exact sample message above → expense, 1700 UZS, category `transport`, correct date/time.
- An `➕` income variant → income, correct sign.
- A message missing the `🕓` line → `null` (falls through).
- Plain casual text (`"coffee 5 dollars"`) → `null` (falls through — confirms the AI path still owns free-form text).
- A currency other than UZS on the amount line → correctly extracted.

## Part 2: Web Dashboard Analytics Tab

### Shared data: `web/src/stores/transactions.ts`

New Pinia store. Today, `TransactionList.vue` owns its own `onSnapshot` Firestore subscription directly. Since the new Analytics view needs the same underlying data, the subscription moves into this store (subscribed once, keyed by `userId`, torn down on unsubscribe/logout). Both `TransactionList.vue` and the new `Analytics.vue` read `transactions`/`loading` from the store instead of managing their own listener. This avoids re-subscribing to Firestore every time the user switches tabs, and gives Analytics the full transaction set to aggregate client-side without extra reads.

`TransactionList.vue`'s edit/delete/save logic (`updateDoc`/`deleteDoc` calls) stays where it is — only the read subscription moves.

### Tabs: `DashboardView.vue`

Local component state, no router change:

```ts
const activeTab = ref<"transactions" | "analytics">("transactions");
```

Rendered as a pill switcher (reusing the same tab visual pattern already prototyped) above the existing `<section v-else>` block; that section now conditionally renders `<TransactionList>` or the new `<Analytics>` component based on `activeTab`, instead of always showing `TransactionList`.

### `web/src/components/Analytics.vue`

Props: `userId: string` (kept for symmetry with `TransactionList`, though data comes from the store). Contains:

- **Period switcher**: local `ref<"month" | "3months" | "all">`, pill buttons matching the Layout A mockup (approved during brainstorming).
- **Filtered transactions**: computed property filtering the store's full transaction list by `date` against the selected period's start boundary. "All time" = no filter.
- **Stat tiles** (income / expenses / net): computed sums over the filtered set, reusing `--income`/`--expense` color tokens from `style.css`.
- **Category donut**: `vue-chartjs` `<Doughnut>`, expense transactions only, grouped by `category`. Categories beyond the top 5 by amount collapse into an "Other" slice. Empty period → replaced with a centered "No transactions in this period" message instead of an empty chart.
- **Trend chart**: `vue-chartjs` `<Bar>`, grouped/stacked income vs. expense, bucketed by:
  - **Month** → daily buckets (day-of-month on the x-axis)
  - **3 months** → weekly buckets
  - **All time** → monthly buckets
  
  Same empty-state treatment as the donut.
- **Chart coloring**: built from the existing design tokens (`--accent`, `--income`, `--expense`) plus a small extra categorical set for donut slices beyond category 1, chosen for contrast in both light and dark mode (the app's `style.css` already defines both palettes via `prefers-color-scheme`).

### Testing

- Pure aggregation functions (period-bucketing, category grouping, top-5-collapse) extracted into a plain module (e.g. `web/src/analytics.ts`) so they're unit-testable without mounting the Vue component.
- No new Firestore interaction to test — `Analytics.vue` reads from the same store `TransactionList.vue` already exercises.

## Out of Scope for This Slice

- Any other bank's SMS template beyond the emoji-line format described above (e.g. plain-text bank SMS without emoji markers still goes through the AI parser).
- A distinct `TransactionSource` value for bank-SMS-derived transactions.
- Custom date range picker for Analytics (only the three presets).
- Server-side/Firestore-side aggregation (everything is computed client-side from the already-fetched transaction list).
- Fixing the underlying Anthropic billing issue (account-level, not a code change).
