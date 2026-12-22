<script setup lang="ts">
import type { PortfolioEditorDetail } from "@magicportfolio/contracts";
import { computed, inject, onMounted, ref } from "vue";
import { useRoute } from "vue-router";
import PortfolioRenderer from "../components/portfolio/PortfolioRenderer.vue";
import BaseCard from "../components/ui/BaseCard.vue";

const route = useRoute();
const ssrPortfolio = inject<PortfolioEditorDetail | null>(
  "ssrPublicPortfolio",
  null
);

function getHydratedPortfolio(): PortfolioEditorDetail | null {
  if (ssrPortfolio) return ssrPortfolio;
  if (typeof window !== "undefined") {
    const state = (
      window as unknown as {
        __MAGICPORTFOLIO_STATE__?: {
          publicPortfolio?: PortfolioEditorDetail | null;
        };
      }
    ).__MAGICPORTFOLIO_STATE__;
    if (state?.publicPortfolio) {
      return state.publicPortfolio;
    }
  }
  return null;
}

const slug = computed(() => String(route.params.slug ?? ""));
const portfolio = ref<PortfolioEditorDetail | null>(getHydratedPortfolio());
const loading = ref(portfolio.value === null);
const notFound = ref(false);

onMounted(async () => {
  if (portfolio.value && portfolio.value.slug === slug.value) {
    loading.value = false;
    return;
  }
  loading.value = true;
  notFound.value = false;
  try {
    const res = await fetch(
      `/api/v1/public/portfolios/${encodeURIComponent(slug.value)}`
    );
    if (!res.ok) {
      portfolio.value = null;
      notFound.value = true;
      return;
    }
    const data = (await res.json()) as { portfolio: PortfolioEditorDetail };
    portfolio.value = data.portfolio;
  } catch {
    notFound.value = true;
  } finally {
    loading.value = false;
  }
});
</script>

<template>
  <main class="mp-public-wrap">
    <div v-if="loading" class="mp-public-state">
      <BaseCard>
        <p>Loading portfolio...</p>
      </BaseCard>
    </div>

    <div v-else-if="notFound || !portfolio" class="mp-public-state">
      <BaseCard>
        <h1>Portfolio not found</h1>
        <p>
          This portfolio does not exist or has not been published yet.
        </p>
      </BaseCard>
    </div>

    <PortfolioRenderer
      v-else
      :title="portfolio.title"
      :template-key="portfolio.templateKey"
      :theme="portfolio.theme"
      :sections="portfolio.sections"
      :asset-base-url="`/p/${encodeURIComponent(portfolio.slug)}/assets`"
      full-page
    />
  </main>
</template>

<style scoped>
.mp-public-wrap {
  min-height: 100vh;
}

.mp-public-state {
  max-width: 32rem;
  margin: 4rem auto;
  padding: 0 1rem;
  text-align: center;
}
</style>
