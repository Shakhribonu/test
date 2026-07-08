<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from "vue";
import { useRouter } from "vue-router";
import { useAuthStore } from "../stores/auth";
import { useAccountStore } from "../stores/account";
import { useTransactionsStore } from "../stores/transactions";
import { useBudgetsStore } from "../stores/budgets";
import TransactionList from "../components/TransactionList.vue";
import Analytics from "../components/Analytics.vue";
import Budgets from "../components/Budgets.vue";

const router = useRouter();
const authStore = useAuthStore();
const accountStore = useAccountStore();
const transactionsStore = useTransactionsStore();
const budgetsStore = useBudgetsStore();

const linkCode = ref("");
const activeTab = ref<"transactions" | "analytics" | "budgets">("transactions");

onMounted(() => {
  accountStore.checkLink();
});

watch(
  () => accountStore.linkedUserId,
  (userId) => {
    if (userId) {
      transactionsStore.subscribe(userId);
      budgetsStore.subscribe(userId);
    }
  },
  { immediate: true }
);

onUnmounted(() => {
  transactionsStore.unsubscribeAll();
  budgetsStore.unsubscribeAll();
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
        <button
          type="button"
          class="tab"
          :class="{ active: activeTab === 'budgets' }"
          @click="activeTab = 'budgets'"
        >
          Budgets
        </button>
      </div>

      <TransactionList v-if="activeTab === 'transactions'" />
      <Analytics v-else-if="activeTab === 'analytics'" />
      <Budgets v-else />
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
