<script setup lang="ts">
import { ref } from "vue";
import BaseButton from "../components/ui/BaseButton.vue";
import BaseCard from "../components/ui/BaseCard.vue";
import BaseInput from "../components/ui/BaseInput.vue";
import { ApiClientError } from "../lib/api";
import { useAuthStore } from "../stores/auth";

const authStore = useAuthStore();

const email = ref("");
const submittedMessage = ref("");
const formError = ref("");

async function handleSubmit(): Promise<void> {
  formError.value = "";
  submittedMessage.value = "";
  try {
    submittedMessage.value = await authStore.forgotPassword(email.value);
  } catch (error) {
    formError.value =
      error instanceof ApiClientError
        ? error.message
        : "Unable to process request.";
  }
}
</script>

<template>
  <main class="mp-auth-page">
    <BaseCard class="mp-auth-card">
      <h1 class="mp-auth-title">Reset your password</h1>
      <p class="mp-auth-subtitle">
        Enter your email address and we'll send you a reset link.
      </p>

      <p v-if="formError" class="mp-auth-alert" role="alert">
        {{ formError }}
      </p>
      <p v-if="submittedMessage" class="mp-auth-success" role="status">
        {{ submittedMessage }}
      </p>

      <form class="mp-auth-form" @submit.prevent="handleSubmit">
        <BaseInput
          v-model="email"
          label="Email"
          type="email"
          autocomplete="email"
          placeholder="you@example.com"
          required
        />
        <BaseButton type="submit" full-width :loading="authStore.loading">
          Send reset link
        </BaseButton>
      </form>

      <p class="mp-auth-footer">
        <RouterLink to="/login">Back to sign in</RouterLink>
      </p>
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
  margin: 0 0 0.25rem;
  font-size: 1.5rem;
}

.mp-auth-subtitle {
  margin: 0 0 1.25rem;
  color: var(--text-muted);
  font-size: 0.9375rem;
}

.mp-auth-alert {
  margin: 0 0 1rem;
  padding: 0.75rem;
  border-radius: var(--radius-sm);
  background: rgba(220, 38, 38, 0.1);
  color: var(--danger);
  font-size: 0.875rem;
}

.mp-auth-success {
  margin: 0 0 1rem;
  padding: 0.75rem;
  border-radius: var(--radius-sm);
  background: rgba(22, 163, 74, 0.12);
  color: var(--success);
  font-size: 0.875rem;
}

.mp-auth-form {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.mp-auth-footer {
  margin: 1.25rem 0 0;
  text-align: center;
  font-size: 0.875rem;
}
</style>
