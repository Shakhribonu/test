<script setup lang="ts">
import { onMounted, ref } from "vue";
import { useRouter } from "vue-router";
import { useAuthStore } from "../stores/auth";
import { useAccountStore } from "../stores/account";
import TransactionList from "../components/TransactionList.vue";

const router = useRouter();
const authStore = useAuthStore();
const accountStore = useAccountStore();

const linkCode = ref("");

onMounted(() => {
  accountStore.checkLink();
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
      <TransactionList :user-id="accountStore.linkedUserId" />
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
