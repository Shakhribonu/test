<script setup lang="ts">
import { computed, ref } from "vue";
import { deleteDoc, doc, updateDoc } from "firebase/firestore";
import { db } from "../firebase";
import { useTransactionsStore } from "../stores/transactions";
import { CATEGORIES, categoryIcon } from "../categories";
import { capitalize, formatAmount, formatDate } from "../format";
import type { Transaction } from "../types";

const transactionsStore = useTransactionsStore();

const editingId = ref<string | null>(null);
const editCategory = ref("");
const editDescription = ref("");

const searchText = ref("");
const filterCategory = ref("");
const minAmount = ref("");
const maxAmount = ref("");

const hasActiveFilters = computed(
  () => searchText.value !== "" || filterCategory.value !== "" || minAmount.value !== "" || maxAmount.value !== ""
);

function clearFilters() {
  searchText.value = "";
  filterCategory.value = "";
  minAmount.value = "";
  maxAmount.value = "";
}

const filteredTransactions = computed(() => {
  const search = searchText.value.trim().toLowerCase();
  const min = minAmount.value === "" ? null : Number.parseFloat(minAmount.value);
  const max = maxAmount.value === "" ? null : Number.parseFloat(maxAmount.value);

  return transactionsStore.transactions.filter((t) => {
    if (search && !t.description.toLowerCase().includes(search) && !t.category.toLowerCase().includes(search)) {
      return false;
    }
    if (filterCategory.value && t.category !== filterCategory.value) {
      return false;
    }
    const absValue = Math.abs(t.amount) / 100;
    if (min !== null && Number.isFinite(min) && absValue < min) {
      return false;
    }
    if (max !== null && Number.isFinite(max) && absValue > max) {
      return false;
    }
    return true;
  });
});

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

<template>
  <div>
    <div v-if="!transactionsStore.loading && transactionsStore.transactions.length > 0" class="filter-bar">
      <input v-model="searchText" type="search" placeholder="Search description or category…" />
      <select v-model="filterCategory">
        <option value="">All categories</option>
        <option v-for="c in CATEGORIES" :key="c" :value="c">{{ capitalize(c) }}</option>
      </select>
      <input v-model="minAmount" type="number" min="0" step="0.01" placeholder="Min" class="amount-input" />
      <input v-model="maxAmount" type="number" min="0" step="0.01" placeholder="Max" class="amount-input" />
      <button v-if="hasActiveFilters" type="button" class="btn-ghost" @click="clearFilters">Clear filters</button>
    </div>

    <div class="card list">
      <p v-if="transactionsStore.loading" class="empty">Loading transactions…</p>
      <p v-else-if="transactionsStore.transactions.length === 0" class="empty">No transactions yet.</p>
      <p v-else-if="filteredTransactions.length === 0" class="empty">No transactions match your filters.</p>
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
          <tr v-for="t in filteredTransactions" :key="t.id">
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
            <td>
              <span class="cat-pill" :class="'cat-pill-' + t.category">
                <span class="icon">{{ categoryIcon(t.category) }}</span>{{ capitalize(t.category) }}
              </span>
            </td>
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
  </div>
</template>

<style scoped>
.list {
  margin-top: 1.5rem;
  padding: 0.5rem 1.5rem;
}

.empty {
  padding: 1.5rem 0;
  text-align: center;
}

table {
  width: 100%;
  border-collapse: collapse;
  text-align: left;
}

th {
  padding: 0.75rem 0.5rem;
  font-size: 0.8rem;
  font-weight: 600;
  color: var(--text-muted);
  border-bottom: 1px solid var(--border);
}

td {
  padding: 0.75rem 0.5rem;
  border-bottom: 1px solid var(--border);
}

tr:last-child td {
  border-bottom: none;
}

.income {
  color: var(--income);
  font-weight: 600;
}

.expense {
  color: var(--expense);
  font-weight: 600;
}

.actions {
  display: flex;
  gap: 0.25rem;
}
</style>
