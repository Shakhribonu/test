<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from "vue";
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
import { categoryIcon } from "../categories";
import { capitalize, formatAmount } from "../format";
import {
  bucketTrend,
  categoryColorVar,
  filterByPeriod,
  groupExpensesByCategory,
  monthOverMonthComparison,
  type DateRange,
  type Period,
} from "../analytics";

ChartJS.register(ArcElement, BarElement, CategoryScale, LinearScale, Legend, Tooltip);

const PERIODS: Array<{ value: Period; label: string }> = [
  { value: "month", label: "Month" },
  { value: "3months", label: "3mo" },
  { value: "all", label: "All" },
  { value: "custom", label: "Custom" },
];

const transactionsStore = useTransactionsStore();
const period = ref<Period>("month");

const customFrom = ref("");
const customTo = ref("");
const customRange = computed<DateRange | null>(() => {
  if (!customFrom.value || !customTo.value) {
    return null;
  }
  const from = new Date(`${customFrom.value}T00:00:00Z`);
  const to = new Date(`${customTo.value}T23:59:59.999Z`);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || from > to) {
    return null;
  }
  return { from, to };
});

// Bumped whenever the OS color scheme flips, so computed properties that read
// cssVar() re-evaluate — getComputedStyle() isn't reactive on its own.
const colorSchemeVersion = ref(0);
const colorSchemeQuery = window.matchMedia("(prefers-color-scheme: dark)");
function onColorSchemeChange() {
  colorSchemeVersion.value++;
}

onMounted(() => {
  colorSchemeQuery.addEventListener("change", onColorSchemeChange);
});

onUnmounted(() => {
  colorSchemeQuery.removeEventListener("change", onColorSchemeChange);
});

function cssVar(name: string): string {
  colorSchemeVersion.value;
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

const filtered = computed(() =>
  filterByPeriod(transactionsStore.transactions, period.value, new Date(), customRange.value)
);
const currency = computed(() => filtered.value[0]?.currency ?? transactionsStore.transactions[0]?.currency ?? "USD");
const monthComparison = computed(() => monthOverMonthComparison(transactionsStore.transactions));

const incomeTotal = computed(() =>
  filtered.value.filter((t) => t.amount > 0).reduce((sum, t) => sum + t.amount, 0)
);
const expenseTotal = computed(() =>
  filtered.value.filter((t) => t.amount < 0).reduce((sum, t) => sum + t.amount, 0)
);
const netTotal = computed(() => incomeTotal.value + expenseTotal.value);

const categoryTotals = computed(() => groupExpensesByCategory(filtered.value));
const totalExpense = computed(() => categoryTotals.value.reduce((sum, c) => sum + c.amount, 0));
const trendBuckets = computed(() => bucketTrend(filtered.value, period.value, customRange.value));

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
    <div class="period-row">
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
      <div v-if="period === 'custom'" class="custom-range">
        <input v-model="customFrom" type="date" />
        <span>to</span>
        <input v-model="customTo" type="date" />
      </div>
    </div>

    <div class="card insight-card">
      <span>This month vs last month</span>
      <span v-if="monthComparison.deltaPct === null" class="chip">no data</span>
      <span v-else class="chip" :class="monthComparison.deltaPct > 0 ? 'bad' : 'good'">
        {{ monthComparison.deltaPct > 0 ? "▲" : "▼" }} {{ Math.abs(Math.round(monthComparison.deltaPct)) }}%
      </span>
      <span v-if="monthComparison.categories.length" class="insight-detail">
        Biggest change:
        {{ categoryIcon(monthComparison.categories[0].category) }} {{ capitalize(monthComparison.categories[0].category) }}
        <template v-if="monthComparison.categories[0].deltaPct === null">(new this month)</template>
        <template v-else>
          {{ monthComparison.categories[0].deltaPct > 0 ? "up" : "down" }}
          {{ Math.abs(Math.round(monthComparison.categories[0].deltaPct)) }}%
        </template>
      </span>
    </div>

    <div v-if="period === 'custom' && !customRange" class="card empty-state">
      <p>Pick a start and end date to see this range.</p>
    </div>

    <div v-else-if="!transactionsStore.loading && filtered.length === 0" class="card empty-state">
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
              {{ categoryIcon(c.category) }} {{ capitalize(c.category) }}
              <span class="pct">{{ Math.round((c.amount / totalExpense) * 100) }}%</span>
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

.period-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.75rem;
  margin-bottom: 1rem;
}

.period-tabs {
  margin-bottom: 0;
}

.custom-range {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.85rem;
  color: var(--text-muted);
}

.custom-range input {
  padding: 0.4rem 0.6rem;
  font-size: 0.85rem;
}

.insight-card {
  padding: 0.9rem 1.1rem;
  margin-bottom: 1rem;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.6rem;
  font-size: 0.85rem;
  color: var(--text-muted);
}

.insight-detail {
  margin-left: auto;
  font-size: 0.8rem;
}

.stat-row {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 0.9rem;
  margin-bottom: 1.1rem;
}

.stat-tile {
  padding: 1.1rem 1.2rem;
}

.stat-tile .label {
  font-size: 0.72rem;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--text-muted);
  font-weight: 700;
}

.stat-tile .value {
  font-size: 1.7rem;
  font-weight: 800;
  margin-top: 0.3rem;
  letter-spacing: -0.01em;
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

.legend li {
  display: flex;
  align-items: center;
}

.legend .dot {
  display: inline-block;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  margin-right: 0.4rem;
  flex-shrink: 0;
}

.legend .pct {
  margin-left: auto;
  padding-left: 0.75rem;
  color: var(--text-muted);
  font-weight: 600;
}

.empty-state {
  padding: 1.5rem;
  text-align: center;
  color: var(--text-muted);
}
</style>
