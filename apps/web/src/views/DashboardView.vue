<script setup lang="ts">
import type { PortfolioSummary } from "@magicportfolio/contracts";
import { onMounted, ref } from "vue";
import { useRouter } from "vue-router";
import AppShell from "../components/layout/AppShell.vue";
import BaseBadge from "../components/ui/BaseBadge.vue";
import BaseButton from "../components/ui/BaseButton.vue";
import BaseCard from "../components/ui/BaseCard.vue";
import BaseInput from "../components/ui/BaseInput.vue";
import ConfirmDialog from "../components/ui/ConfirmDialog.vue";
import { ApiClientError } from "../lib/api";
import { useAuthStore } from "../stores/auth";
import { usePortfolioStore } from "../stores/portfolios";
import { useToastStore } from "../stores/toast";

const router = useRouter();
const authStore = useAuthStore();
const portfolioStore = usePortfolioStore();
const toastStore = useToastStore();

const loadError = ref("");

const showCreateModal = ref(false);
const createTitle = ref("");
const createSlug = ref("");
const createError = ref("");
const creating = ref(false);

const editingPortfolio = ref<PortfolioSummary | null>(null);
const editTitle = ref("");
const editSlug = ref("");
const editError = ref("");
const savingEdit = ref(false);

const deletingPortfolio = ref<PortfolioSummary | null>(null);
const deleting = ref(false);
const togglingPublishId = ref<string | null>(null);

async function handleTogglePublish(portfolio: PortfolioSummary): Promise<void> {
  togglingPublishId.value = portfolio.id;
  try {
    if (portfolio.status === "PUBLISHED") {
      await portfolioStore.unpublishPortfolio(portfolio.id);
      toastStore.push("info", "Portfolio unpublished (now a private draft).");
    } else {
      await portfolioStore.publishPortfolio(portfolio.id);
      toastStore.push("success", "Portfolio published!");
    }
  } catch (error) {
    toastStore.push(
      "error",
      error instanceof ApiClientError
        ? error.message
        : "Unable to update publish status."
    );
  } finally {
    togglingPublishId.value = null;
  }
}

async function loadDashboard(): Promise<void> {
  loadError.value = "";
  try {
    await portfolioStore.fetchPortfolios();
  } catch (error) {
    loadError.value =
      error instanceof ApiClientError
        ? error.message
        : "Failed to load portfolios.";
  }
}

onMounted(() => {
  void loadDashboard();
});

function openCreateModal(): void {
  createTitle.value = "";
  createSlug.value = "";
  createError.value = "";
  showCreateModal.value = true;
}

async function handleCreate(): Promise<void> {
  createError.value = "";
  creating.value = true;
  try {
    await portfolioStore.createPortfolio({
      title: createTitle.value,
      ...(createSlug.value.trim() ? { slug: createSlug.value.trim() } : {}),
    });
    showCreateModal.value = false;
    toastStore.push("success", "Portfolio created.");
  } catch (error) {
    createError.value =
      error instanceof ApiClientError
        ? error.message
        : "Unable to create portfolio.";
  } finally {
    creating.value = false;
  }
}

function openEditModal(portfolio: PortfolioSummary): void {
  editingPortfolio.value = portfolio;
  editTitle.value = portfolio.title ?? "";
  editSlug.value = portfolio.slug;
  editError.value = "";
}

async function handleSaveEdit(): Promise<void> {
  if (!editingPortfolio.value) return;
  editError.value = "";
  savingEdit.value = true;
  try {
    await portfolioStore.updatePortfolio(editingPortfolio.value.id, {
      title: editTitle.value,
      slug: editSlug.value,
    });
    editingPortfolio.value = null;
    toastStore.push("success", "Portfolio details updated.");
  } catch (error) {
    editError.value =
      error instanceof ApiClientError
        ? error.message
        : "Unable to update portfolio.";
  } finally {
    savingEdit.value = false;
  }
}

async function handleConfirmDelete(): Promise<void> {
  if (!deletingPortfolio.value) return;
  deleting.value = true;
  try {
    await portfolioStore.deletePortfolio(deletingPortfolio.value.id);
    deletingPortfolio.value = null;
    toastStore.push("success", "Portfolio deleted.");
  } catch (error) {
    toastStore.push(
      "error",
      error instanceof ApiClientError
        ? error.message
        : "Unable to delete portfolio."
    );
  } finally {
    deleting.value = false;
  }
}

function statusTone(status: PortfolioSummary["status"]) {
  if (status === "PUBLISHED") return "success";
  if (status === "ARCHIVED") return "warning";
  return "neutral";
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}
</script>

<template>
  <AppShell>
    <div class="mp-dash">
      <div class="mp-dash__header">
        <div>
          <h1 class="mp-dash__title">
            Welcome, {{ authStore.user?.fullName || authStore.user?.email }}
          </h1>
          <p class="mp-dash__subtitle">
            Create and manage your MagicPortfolio websites.
          </p>
        </div>
        <BaseButton @click="openCreateModal">New portfolio</BaseButton>
      </div>

      <div class="mp-stats">
        <BaseCard>
          <p class="mp-stat__label">Total portfolios</p>
          <p class="mp-stat__value">{{ portfolioStore.stats.total }}</p>
        </BaseCard>
        <BaseCard>
          <p class="mp-stat__label">Published</p>
          <p class="mp-stat__value">{{ portfolioStore.stats.published }}</p>
        </BaseCard>
        <BaseCard>
          <p class="mp-stat__label">Drafts</p>
          <p class="mp-stat__value">{{ portfolioStore.stats.drafts }}</p>
        </BaseCard>
      </div>

      <BaseCard v-if="loadError" class="mp-dash__state">
        <p class="mp-dash__error" role="alert">{{ loadError }}</p>
        <BaseButton variant="secondary" @click="loadDashboard">Retry</BaseButton>
      </BaseCard>

      <BaseCard v-else-if="portfolioStore.loading" class="mp-dash__state">
        <p class="mp-dash__muted">Loading your portfolios...</p>
      </BaseCard>

      <BaseCard
        v-else-if="portfolioStore.portfolios.length === 0"
        class="mp-dash__state"
      >
        <h2 class="mp-empty__title">No portfolios yet</h2>
        <p class="mp-dash__muted">
          Create your first portfolio to reserve its URL slug and start
          building.
        </p>
        <BaseButton @click="openCreateModal">Create your first portfolio</BaseButton>
      </BaseCard>

      <div v-else class="mp-portfolio-grid">
        <BaseCard
          v-for="portfolio in portfolioStore.portfolios"
          :key="portfolio.id"
          class="mp-portfolio-card"
        >
          <div class="mp-portfolio-card__top">
            <div>
              <h2 class="mp-portfolio-card__title">
                {{ portfolio.title || "Untitled Portfolio" }}
              </h2>
              <p class="mp-portfolio-card__slug">/p/{{ portfolio.slug }}</p>
            </div>
            <BaseBadge :tone="statusTone(portfolio.status)">
              {{ portfolio.status }}
            </BaseBadge>
          </div>

          <p class="mp-portfolio-card__meta">
            Updated {{ formatDate(portfolio.updatedAt) }}
          </p>

          <div class="mp-portfolio-card__actions">
            <BaseButton
              @click="router.push(`/portfolios/${portfolio.id}/edit`)"
            >
              Edit
            </BaseButton>
            <BaseButton
              variant="secondary"
              @click="router.push(`/portfolios/${portfolio.id}/import`)"
            >
              Import
            </BaseButton>
            <BaseButton
              variant="secondary"
              :loading="togglingPublishId === portfolio.id"
              @click="handleTogglePublish(portfolio)"
            >
              {{ portfolio.status === "PUBLISHED" ? "Unpublish" : "Publish" }}
            </BaseButton>
            <a
              v-if="portfolio.status === 'PUBLISHED'"
              :href="`/p/${encodeURIComponent(portfolio.slug)}`"
              target="_blank"
              rel="noopener noreferrer"
              class="mp-live-link"
            >
              View Live ↗
            </a>
            <BaseButton
              variant="secondary"
              @click="openEditModal(portfolio)"
            >
              Rename
            </BaseButton>
            <BaseButton
              variant="danger"
              @click="deletingPortfolio = portfolio"
            >
              Delete
            </BaseButton>
          </div>
        </BaseCard>
      </div>
    </div>

    <!-- Create Portfolio Modal -->
    <div
      v-if="showCreateModal"
      class="mp-modal-backdrop"
      @click.self="!creating && (showCreateModal = false)"
    >
      <div
        class="mp-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Create portfolio"
      >
        <h2 class="mp-modal__title">Create new portfolio</h2>
        <p v-if="createError" class="mp-modal__error" role="alert">
          {{ createError }}
        </p>
        <form class="mp-modal__form" @submit.prevent="handleCreate">
          <BaseInput
            v-model="createTitle"
            label="Portfolio title"
            placeholder="Senior Software Engineer Portfolio"
            required
          />
          <BaseInput
            v-model="createSlug"
            label="URL slug (optional)"
            placeholder="ada-lovelace"
            hint="Lowercase letters, numbers, and hyphens. Leave blank to auto-generate."
          />
          <div class="mp-modal__actions">
            <BaseButton
              variant="secondary"
              :disabled="creating"
              @click="showCreateModal = false"
            >
              Cancel
            </BaseButton>
            <BaseButton type="submit" :loading="creating">
              Create portfolio
            </BaseButton>
          </div>
        </form>
      </div>
    </div>

    <!-- Edit Portfolio Modal -->
    <div
      v-if="editingPortfolio"
      class="mp-modal-backdrop"
      @click.self="!savingEdit && (editingPortfolio = null)"
    >
      <div
        class="mp-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Edit portfolio details"
      >
        <h2 class="mp-modal__title">Edit portfolio details</h2>
        <p v-if="editError" class="mp-modal__error" role="alert">
          {{ editError }}
        </p>
        <form class="mp-modal__form" @submit.prevent="handleSaveEdit">
          <BaseInput
            v-model="editTitle"
            label="Portfolio title"
            required
          />
          <BaseInput
            v-model="editSlug"
            label="URL slug"
            required
          />
          <div class="mp-modal__actions">
            <BaseButton
              variant="secondary"
              :disabled="savingEdit"
              @click="editingPortfolio = null"
            >
              Cancel
            </BaseButton>
            <BaseButton type="submit" :loading="savingEdit">
              Save changes
            </BaseButton>
          </div>
        </form>
      </div>
    </div>

    <ConfirmDialog
      :open="Boolean(deletingPortfolio)"
      title="Delete portfolio?"
      :description="`Are you sure you want to delete '${deletingPortfolio?.title || deletingPortfolio?.slug}'? This action cannot be undone.`"
      confirm-label="Delete portfolio"
      :loading="deleting"
      @cancel="deletingPortfolio = null"
      @confirm="handleConfirmDelete"
    />
  </AppShell>
</template>

<style scoped>
.mp-dash {
  display: flex;
  flex-direction: column;
  gap: 1.5rem;
}

.mp-dash__header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
}

.mp-dash__title {
  margin: 0 0 0.25rem;
  font-size: 1.625rem;
}

.mp-dash__subtitle {
  margin: 0;
  color: var(--text-muted);
}

.mp-stats {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
  gap: 1rem;
}

.mp-stat__label {
  margin: 0 0 0.25rem;
  font-size: 0.875rem;
  color: var(--text-muted);
}

.mp-stat__value {
  margin: 0;
  font-size: 1.75rem;
  font-weight: 700;
}

.mp-dash__state {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 0.75rem;
  padding: 2.5rem 1.5rem;
}

.mp-empty__title {
  margin: 0;
  font-size: 1.125rem;
}

.mp-dash__muted {
  margin: 0;
  color: var(--text-muted);
}

.mp-dash__error {
  margin: 0;
  color: var(--danger);
}

.mp-portfolio-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(19rem, 1fr));
  gap: 1rem;
}

.mp-portfolio-card {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.mp-portfolio-card__top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
}

.mp-portfolio-card__title {
  margin: 0 0 0.25rem;
  font-size: 1.0625rem;
}

.mp-portfolio-card__slug {
  margin: 0;
  font-size: 0.8125rem;
  color: var(--text-muted);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
}

.mp-portfolio-card__meta {
  margin: 0;
  font-size: 0.8125rem;
  color: var(--text-muted);
}

.mp-portfolio-card__actions {
  margin-top: auto;
  padding-top: 0.5rem;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}

.mp-live-link {
  font-size: 0.875rem;
  font-weight: 600;
  padding: 0.35rem 0.5rem;
}

.mp-modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 50;
  display: grid;
  place-items: center;
  padding: 1rem;
  background: rgba(15, 23, 42, 0.55);
}

.mp-modal {
  width: 100%;
  max-width: 28rem;
  background: var(--bg-elevated);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-md);
  padding: 1.5rem;
}

.mp-modal__title {
  margin: 0 0 1rem;
  font-size: 1.25rem;
}

.mp-modal__error {
  margin: 0 0 1rem;
  padding: 0.75rem;
  border-radius: var(--radius-sm);
  background: rgba(220, 38, 38, 0.1);
  color: var(--danger);
  font-size: 0.875rem;
}

.mp-modal__form {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.mp-modal__actions {
  display: flex;
  justify-content: flex-end;
  gap: 0.75rem;
  margin-top: 0.25rem;
}
</style>
