<script setup lang="ts">
import { onMounted, onUnmounted, ref } from "vue";
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  updateDoc,
  where,
  type Unsubscribe,
} from "firebase/firestore";
import { db } from "../firebase";
import { CATEGORIES } from "../categories";
import { capitalize, formatAmount, formatDate } from "../format";
import type { Transaction } from "../types";

const props = defineProps<{ userId: string }>();

const transactions = ref<Transaction[]>([]);
const loading = ref(true);
const editingId = ref<string | null>(null);
const editCategory = ref("");
const editDescription = ref("");

let unsubscribe: Unsubscribe | null = null;

onMounted(() => {
  const q = query(
    collection(db, "transactions"),
    where("userId", "==", props.userId),
    orderBy("date", "desc")
  );
  unsubscribe = onSnapshot(q, (snap) => {
    transactions.value = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Transaction);
    loading.value = false;
  });
});

onUnmounted(() => {
  unsubscribe?.();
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
  <div class="card list">
    <p v-if="loading" class="empty">Loading transactions…</p>
    <p v-else-if="transactions.length === 0" class="empty">No transactions yet.</p>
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
        <tr v-for="t in transactions" :key="t.id">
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
