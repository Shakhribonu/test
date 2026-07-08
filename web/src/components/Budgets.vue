<script setup lang="ts">
import { computed, ref } from "vue";
import { useTransactionsStore } from "../stores/transactions";
import { useBudgetsStore } from "../stores/budgets";
import { CATEGORIES } from "../categories";
import { capitalize } from "../format";
import { filterByPeriod, sumExpensesByCategory } from "../analytics";

const transactionsStore = useTransactionsStore();
const budgetsStore = useBudgetsStore();

const BUDGETABLE_CATEGORIES = CATEGORIES.filter((c) => c !== "salary");

const editing = ref(false);
const draft = ref<Record<string, string>>({});

const currency = computed(() => transactionsStore.transactions[0]?.currency ?? "USD");

function money(amount: number): string {
  return `${(amount / 100).toFixed(2)} ${currency.value}`;
}

const spentThisMonth = computed(() => sumExpensesByCategory(filterByPeriod(transactionsStore.transactions, "month")));

const rows = computed(() =>
  BUDGETABLE_CATEGORIES.filter((category) => (budgetsStore.limits[category] ?? 0) > 0).map((category) => {
    const limit = budgetsStore.limits[category] ?? 0;
    const spent = spentThisMonth.value[category] ?? 0;
    const pct = limit > 0 ? Math.min((spent / limit) * 100, 100) : 0;
    const state = spent >= limit ? "over" : spent >= limit * 0.8 ? "warn" : "ok";
    return { category, limit, spent, pct, state };
  })
);

function startEdit() {
  draft.value = Object.fromEntries(
    BUDGETABLE_CATEGORIES.map((category) => [category, ((budgetsStore.limits[category] ?? 0) / 100).toString()])
  );
  editing.value = true;
}

function cancelEdit() {
  editing.value = false;
}

async function saveEdit() {
  const limits: Record<string, number> = {};
  for (const category of BUDGETABLE_CATEGORIES) {
    const raw = Number.parseFloat(draft.value[category] || "0");
    limits[category] = Number.isFinite(raw) && raw > 0 ? Math.round(raw * 100) : 0;
  }
  await budgetsStore.setLimits(limits);
  editing.value = false;
}
</script>

<template>
  <div class="budgets">
    <div class="card budgets-card">
      <div class="budgets-header">
        <h3>Monthly budgets</h3>
        <button v-if="!editing" type="button" class="btn-ghost" @click="startEdit">Edit</button>
      </div>

      <template v-if="!editing">
        <p v-if="rows.length === 0" class="empty-state">No budgets set yet. Click Edit to set monthly limits per category.</p>
        <ul v-else class="budget-list">
          <li v-for="row in rows" :key="row.category" class="budget-row">
            <div class="budget-row-top">
              <span class="budget-category">{{ capitalize(row.category) }}</span>
              <span class="budget-amounts">{{ money(row.spent) }} of {{ money(row.limit) }}</span>
            </div>
            <div class="progress-track">
              <div
                class="progress-fill"
                :class="{ warn: row.state === 'warn', over: row.state === 'over' }"
                :style="{ width: row.pct + '%' }"
              ></div>
            </div>
          </li>
        </ul>
      </template>

      <template v-else>
        <div class="budget-form">
          <label v-for="category in BUDGETABLE_CATEGORIES" :key="category" class="budget-field">
            <span>{{ capitalize(category) }}</span>
            <input v-model="draft[category]" type="number" min="0" step="0.01" placeholder="0.00" />
          </label>
        </div>
        <div class="budget-form-actions">
          <button type="button" class="btn btn-primary" @click="saveEdit">Save</button>
          <button type="button" class="btn-ghost" @click="cancelEdit">Cancel</button>
        </div>
      </template>
    </div>
  </div>
</template>

<style scoped>
.budgets {
  margin-top: 1.5rem;
}

.budgets-card {
  padding: 1.25rem;
}

.budgets-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 0.75rem;
}

.budgets-header h3 {
  margin: 0;
  font-size: 0.9rem;
}

.empty-state {
  padding: 1rem 0;
  text-align: center;
  color: var(--text-muted);
}

.budget-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
}

.budget-row-top {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  margin-bottom: 0.35rem;
  font-size: 0.85rem;
}

.budget-category {
  font-weight: 600;
}

.budget-amounts {
  color: var(--text-muted);
  font-size: 0.8rem;
}

.budget-form {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(160px, 1fr));
  gap: 0.75rem;
}

.budget-field {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  font-size: 0.8rem;
  font-weight: 600;
  color: var(--text-muted);
}

.budget-form-actions {
  display: flex;
  gap: 0.5rem;
  margin-top: 1rem;
}
</style>
