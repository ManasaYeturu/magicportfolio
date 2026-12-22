import type {
  CreatePortfolioRequest,
  PortfolioListResponse,
  PortfolioResponse,
  PortfolioStats,
  PortfolioSummary,
  UpdatePortfolioRequest,
} from "@magicportfolio/contracts";
import { defineStore } from "pinia";
import { ref } from "vue";
import { apiRequest } from "../lib/api";

export const usePortfolioStore = defineStore("portfolios", () => {
  const portfolios = ref<PortfolioSummary[]>([]);
  const stats = ref<PortfolioStats>({ total: 0, drafts: 0, published: 0 });
  const loading = ref(false);

  async function fetchPortfolios(): Promise<void> {
    loading.value = true;
    try {
      const data = await apiRequest<PortfolioListResponse>(
        "/api/v1/portfolios"
      );
      portfolios.value = data.portfolios;
      stats.value = data.stats;
    } finally {
      loading.value = false;
    }
  }

  async function createPortfolio(
    payload: CreatePortfolioRequest
  ): Promise<PortfolioSummary> {
    const data = await apiRequest<PortfolioResponse>("/api/v1/portfolios", {
      method: "POST",
      body: payload,
    });
    await fetchPortfolios();
    return data.portfolio;
  }

  async function updatePortfolio(
    portfolioId: string,
    payload: UpdatePortfolioRequest
  ): Promise<PortfolioSummary> {
    const data = await apiRequest<PortfolioResponse>(
      `/api/v1/portfolios/${portfolioId}`,
      {
        method: "PATCH",
        body: payload,
      }
    );
    await fetchPortfolios();
    return data.portfolio;
  }

  async function deletePortfolio(portfolioId: string): Promise<void> {
    await apiRequest(`/api/v1/portfolios/${portfolioId}`, {
      method: "DELETE",
    });
    await fetchPortfolios();
  }

  async function publishPortfolio(
    portfolioId: string
  ): Promise<PortfolioSummary> {
    const data = await apiRequest<PortfolioResponse>(
      `/api/v1/portfolios/${portfolioId}/publish`,
      { method: "POST" }
    );
    await fetchPortfolios();
    return data.portfolio;
  }

  async function unpublishPortfolio(
    portfolioId: string
  ): Promise<PortfolioSummary> {
    const data = await apiRequest<PortfolioResponse>(
      `/api/v1/portfolios/${portfolioId}/unpublish`,
      { method: "POST" }
    );
    await fetchPortfolios();
    return data.portfolio;
  }

  return {
    portfolios,
    stats,
    loading,
    fetchPortfolios,
    createPortfolio,
    updatePortfolio,
    deletePortfolio,
    publishPortfolio,
    unpublishPortfolio,
  };
});
