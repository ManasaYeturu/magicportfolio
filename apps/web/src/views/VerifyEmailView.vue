<script setup lang="ts">
import { onMounted, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import BaseButton from "../components/ui/BaseButton.vue";
import BaseCard from "../components/ui/BaseCard.vue";
import BaseInput from "../components/ui/BaseInput.vue";
import { ApiClientError } from "../lib/api";
import { useAuthStore } from "../stores/auth";

const route = useRoute();
const router = useRouter();
const authStore = useAuthStore();

const tokenInput = ref(
  typeof route.query.token === "string" ? route.query.token : ""
);
const status = ref<"idle" | "verifying" | "success" | "error">("idle");
const errorMessage = ref("");

async function submitToken(token: string): Promise<void> {
  status.value = "verifying";
  errorMessage.value = "";
  try {
    await authStore.verifyEmail(token);
    status.value = "success";
  } catch (error) {
    status.value = "error";
    errorMessage.value =
      error instanceof ApiClientError
        ? error.message
        : "Verification failed. Please check your link.";
  }
}

onMounted(() => {
  if (tokenInput.value) {
    void submitToken(tokenInput.value);
  }
});
</script>

<template>
  <main class="mp-auth-page">
    <BaseCard class="mp-auth-card">
      <h1 class="mp-auth-title">Email verification</h1>

      <p v-if="status === 'verifying'" class="mp-auth-subtitle">
        Verifying your email address...
      </p>

      <div v-else-if="status === 'success'" class="mp-auth-stack">
        <p class="mp-auth-success">
          Your email address has been verified!
        </p>
        <BaseButton
          full-width
          @click="router.push(authStore.isAuthenticated ? '/dashboard' : '/login')"
        >
          {{ authStore.isAuthenticated ? "Go to Dashboard" : "Sign in" }}
        </BaseButton>
      </div>

      <form
        v-else
        class="mp-auth-stack"
        @submit.prevent="submitToken(tokenInput)"
      >
        <p v-if="errorMessage" class="mp-auth-alert" role="alert">
          {{ errorMessage }}
        </p>
        <p class="mp-auth-subtitle">
          Paste your verification token below if it was not filled automatically.
        </p>
        <BaseInput
          v-model="tokenInput"
          label="Verification token"
          placeholder="Paste token"
          required
        />
        <BaseButton type="submit" full-width :loading="authStore.loading">
          Verify email
        </BaseButton>
      </form>
    </BaseCard>
  </main>
</template>

<style scoped>
.mp-auth-page {
  min-height: 100vh;
  display: grid;
  place-items: center;
  padding: 1.5rem;
}

.mp-auth-card {
  width: 100%;
  max-width: 26rem;
}

.mp-auth-title {
  margin: 0 0 0.75rem;
  font-size: 1.5rem;
}

.mp-auth-subtitle {
  margin: 0;
  color: var(--text-muted);
  font-size: 0.9375rem;
}

.mp-auth-success {
  margin: 0;
  padding: 0.75rem;
  border-radius: var(--radius-sm);
  background: rgba(22, 163, 74, 0.12);
  color: var(--success);
  font-weight: 500;
}

.mp-auth-alert {
  margin: 0;
  padding: 0.75rem;
  border-radius: var(--radius-sm);
  background: rgba(220, 38, 38, 0.1);
  color: var(--danger);
  font-size: 0.875rem;
}

.mp-auth-stack {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}
</style>
