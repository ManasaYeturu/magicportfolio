<script setup lang="ts">
import { ref } from "vue";
import { useRouter } from "vue-router";
import AppShell from "../components/layout/AppShell.vue";
import BaseButton from "../components/ui/BaseButton.vue";
import BaseCard from "../components/ui/BaseCard.vue";
import { ApiClientError } from "../lib/api";
import { useAuthStore } from "../stores/auth";
import { useToastStore } from "../stores/toast";

const router = useRouter();
const authStore = useAuthStore();
const toastStore = useToastStore();

const errorMessage = ref("");

async function handleResend(): Promise<void> {
  errorMessage.value = "";
  try {
    const message = await authStore.resendVerification();
    toastStore.push("success", message);
  } catch (error) {
    errorMessage.value =
      error instanceof ApiClientError
        ? error.message
        : "Unable to resend verification email.";
  }
}

async function handleRefreshStatus(): Promise<void> {
  const user = await authStore.fetchMe();
  if (user?.emailVerified) {
    toastStore.push("success", "Email verified!");
    await router.push("/dashboard");
  } else {
    toastStore.push("info", "Email is still unverified.");
  }
}
</script>

<template>
  <AppShell>
    <div class="mp-verify-wrap">
      <BaseCard class="mp-verify-card">
        <h1 class="mp-verify-title">Verify your email address</h1>
        <p class="mp-verify-text">
          We sent a verification link to
          <strong>{{ authStore.user?.email }}</strong>. You must verify your
          email before creating or managing portfolios.
        </p>

        <p v-if="errorMessage" class="mp-verify-error" role="alert">
          {{ errorMessage }}
        </p>

        <div class="mp-verify-actions">
          <BaseButton :loading="authStore.loading" @click="handleResend">
            Resend verification email
          </BaseButton>
          <BaseButton variant="secondary" @click="handleRefreshStatus">
            I've verified my email
          </BaseButton>
        </div>
      </BaseCard>
    </div>
  </AppShell>
</template>

<style scoped>
.mp-verify-wrap {
  display: grid;
  place-items: center;
  padding-top: 2rem;
}

.mp-verify-card {
  width: 100%;
  max-width: 32rem;
}

.mp-verify-title {
  margin: 0 0 0.75rem;
  font-size: 1.375rem;
}

.mp-verify-text {
  margin: 0 0 1.25rem;
  color: var(--text-muted);
}

.mp-verify-error {
  margin: 0 0 1rem;
  padding: 0.75rem;
  border-radius: var(--radius-sm);
  background: rgba(220, 38, 38, 0.1);
  color: var(--danger);
  font-size: 0.875rem;
}

.mp-verify-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
}
</style>
