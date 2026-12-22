<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { useRouter } from "vue-router";
import AppShell from "../components/layout/AppShell.vue";
import BaseBadge from "../components/ui/BaseBadge.vue";
import BaseButton from "../components/ui/BaseButton.vue";
import BaseCard from "../components/ui/BaseCard.vue";
import ConfirmDialog from "../components/ui/ConfirmDialog.vue";
import { ApiClientError } from "../lib/api";
import { useAuthStore } from "../stores/auth";
import { useToastStore } from "../stores/toast";

const router = useRouter();
const authStore = useAuthStore();
const toastStore = useToastStore();

const loading = ref(false);
const errorMessage = ref("");
const revokingId = ref<string | null>(null);
const confirmRevokeOthers = ref(false);
const revokingOthers = ref(false);

const hasOtherSessions = computed(
  () => authStore.sessions.filter((s) => !s.isCurrent).length > 0
);

async function loadSessions(): Promise<void> {
  loading.value = true;
  errorMessage.value = "";
  try {
    await authStore.fetchSessions();
  } catch (error) {
    errorMessage.value =
      error instanceof ApiClientError
        ? error.message
        : "Unable to load active sessions.";
  } finally {
    loading.value = false;
  }
}

onMounted(() => {
  void loadSessions();
});

async function handleRevoke(sessionId: string, isCurrent: boolean): Promise<void> {
  revokingId.value = sessionId;
  try {
    await authStore.revokeSession(sessionId);
    toastStore.push("success", "Session revoked.");
    if (isCurrent) {
      await router.push("/login");
    }
  } catch (error) {
    toastStore.push(
      "error",
      error instanceof ApiClientError
        ? error.message
        : "Unable to revoke session."
    );
  } finally {
    revokingId.value = null;
  }
}

async function handleRevokeOthers(): Promise<void> {
  revokingOthers.value = true;
  try {
    await authStore.revokeOtherSessions();
    confirmRevokeOthers.value = false;
    toastStore.push("success", "All other sessions have been signed out.");
  } catch (error) {
    toastStore.push(
      "error",
      error instanceof ApiClientError
        ? error.message
        : "Unable to revoke other sessions."
    );
  } finally {
    revokingOthers.value = false;
  }
}

function formatDateTime(iso: string | null): string {
  if (!iso) return "Never";
  return new Date(iso).toLocaleString();
}
</script>

<template>
  <AppShell>
    <div class="mp-sessions">
      <div class="mp-sessions__header">
        <div>
          <h1 class="mp-sessions__title">Active sessions</h1>
          <p class="mp-sessions__subtitle">
            Manage devices and browsers currently signed in to your account.
          </p>
        </div>
        <BaseButton
          v-if="hasOtherSessions"
          variant="danger"
          @click="confirmRevokeOthers = true"
        >
          Sign out other sessions
        </BaseButton>
      </div>

      <BaseCard v-if="errorMessage">
        <p class="mp-sessions__error" role="alert">{{ errorMessage }}</p>
      </BaseCard>

      <BaseCard v-else-if="loading">
        <p class="mp-sessions__muted">Loading active sessions...</p>
      </BaseCard>

      <div v-else class="mp-sessions__list">
        <BaseCard
          v-for="session in authStore.sessions"
          :key="session.id"
          class="mp-session-row"
        >
          <div class="mp-session-row__info">
            <div class="mp-session-row__title">
              <span>{{ session.userAgent || "Unknown browser or client" }}</span>
              <BaseBadge v-if="session.isCurrent" tone="success">
                Current
              </BaseBadge>
            </div>
            <p class="mp-session-row__meta">
              IP: {{ session.ipAddress || "Unknown" }} · Last active:
              {{ formatDateTime(session.lastUsedAt) }} · Expires:
              {{ formatDateTime(session.expiresAt) }}
            </p>
          </div>

          <BaseButton
            variant="secondary"
            :loading="revokingId === session.id"
            @click="handleRevoke(session.id, session.isCurrent)"
          >
            {{ session.isCurrent ? "Sign out" : "Revoke" }}
          </BaseButton>
        </BaseCard>
      </div>
    </div>

    <ConfirmDialog
      :open="confirmRevokeOthers"
      title="Sign out all other sessions?"
      description="Every other device signed in to your account will be logged out immediately. Your current session will remain active."
      confirm-label="Sign out other sessions"
      :loading="revokingOthers"
      @cancel="confirmRevokeOthers = false"
      @confirm="handleRevokeOthers"
    />
  </AppShell>
</template>

<style scoped>
.mp-sessions {
  display: flex;
  flex-direction: column;
  gap: 1.5rem;
}

.mp-sessions__header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
}

.mp-sessions__title {
  margin: 0 0 0.25rem;
  font-size: 1.625rem;
}

.mp-sessions__subtitle {
  margin: 0;
  color: var(--text-muted);
}

.mp-sessions__error {
  margin: 0;
  color: var(--danger);
}

.mp-sessions__muted {
  margin: 0;
  color: var(--text-muted);
}

.mp-sessions__list {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.mp-session-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
}

.mp-session-row__info {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.mp-session-row__title {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  font-weight: 600;
  word-break: break-word;
}

.mp-session-row__meta {
  margin: 0;
  font-size: 0.8125rem;
  color: var(--text-muted);
}
</style>
