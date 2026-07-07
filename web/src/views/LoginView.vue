<script setup lang="ts">
import { ref } from "vue";
import { useRouter } from "vue-router";
import { useAuthStore } from "../stores/auth";

const router = useRouter();
const authStore = useAuthStore();

const mode = ref<"signIn" | "signUp">("signIn");
const email = ref("");
const password = ref("");
const error = ref("");
const loading = ref(false);

async function submit() {
  error.value = "";
  loading.value = true;
  try {
    if (mode.value === "signIn") {
      await authStore.signInWithEmail(email.value, password.value);
    } else {
      await authStore.signUpWithEmail(email.value, password.value);
    }
    await router.push({ name: "dashboard" });
  } catch (err) {
    error.value = err instanceof Error ? err.message : "Something went wrong.";
  } finally {
    loading.value = false;
  }
}

async function submitGoogle() {
  error.value = "";
  loading.value = true;
  try {
    await authStore.signInWithGoogle();
    await router.push({ name: "dashboard" });
  } catch (err) {
    error.value = err instanceof Error ? err.message : "Something went wrong.";
  } finally {
    loading.value = false;
  }
}
</script>

<template>
  <main class="login">
    <h1>Finance Tracker</h1>
    <div class="card">
      <form @submit.prevent="submit">
        <label>
          Email
          <input v-model="email" type="email" required autocomplete="email" />
        </label>
        <label>
          Password
          <input v-model="password" type="password" required autocomplete="current-password" />
        </label>
        <p v-if="error" class="error">{{ error }}</p>
        <button type="submit" class="btn btn-primary" :disabled="loading">
          {{ mode === "signIn" ? "Sign in" : "Create account" }}
        </button>
      </form>
      <div class="divider"><span>or</span></div>
      <button type="button" class="btn btn-secondary" :disabled="loading" @click="submitGoogle">
        Continue with Google
      </button>
      <button type="button" class="btn-ghost link" @click="mode = mode === 'signIn' ? 'signUp' : 'signIn'">
        {{ mode === "signIn" ? "Need an account? Sign up" : "Already have an account? Sign in" }}
      </button>
    </div>
  </main>
</template>

<style scoped>
.login {
  max-width: 360px;
  margin: 4rem auto;
  padding: 0 1rem;
  display: flex;
  flex-direction: column;
  gap: 1.5rem;
  text-align: center;
}

.card {
  padding: 1.75rem;
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

form {
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
}

label {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  text-align: left;
  font-size: 0.85rem;
  font-weight: 600;
  color: var(--text-muted);
}

.btn {
  width: 100%;
}

.error {
  margin: 0;
  font-size: 0.85rem;
  color: var(--danger);
}

.divider {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  color: var(--text-muted);
  font-size: 0.8rem;
}

.divider::before,
.divider::after {
  content: "";
  flex: 1;
  height: 1px;
  background: var(--border);
}

.link {
  width: 100%;
}
</style>
