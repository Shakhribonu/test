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
      <button type="submit" :disabled="loading">
        {{ mode === "signIn" ? "Sign in" : "Create account" }}
      </button>
    </form>
    <button type="button" :disabled="loading" @click="submitGoogle">Continue with Google</button>
    <button type="button" class="link" @click="mode = mode === 'signIn' ? 'signUp' : 'signIn'">
      {{ mode === "signIn" ? "Need an account? Sign up" : "Already have an account? Sign in" }}
    </button>
  </main>
</template>

<style scoped>
.login {
  max-width: 320px;
  margin: 4rem auto;
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

form {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

label {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  text-align: left;
}

.error {
  color: #c0392b;
}

.link {
  background: none;
  border: none;
  color: inherit;
  text-decoration: underline;
  cursor: pointer;
}
</style>
