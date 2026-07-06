<script setup lang="ts">
import { useRouter } from "vue-router";
import { useAuthStore } from "../stores/auth";

const router = useRouter();
const authStore = useAuthStore();

async function handleSignOut() {
  await authStore.signOut();
  await router.push({ name: "login" });
}
</script>

<template>
  <main class="dashboard">
    <header>
      <h1>Dashboard</h1>
      <div>
        <span>{{ authStore.user?.email }}</span>
        <button type="button" @click="handleSignOut">Sign out</button>
      </div>
    </header>
    <p>Transaction history and spending charts are coming soon.</p>
  </main>
</template>

<style scoped>
.dashboard {
  max-width: 720px;
  margin: 2rem auto;
  padding: 0 1rem;
}

header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
</style>
