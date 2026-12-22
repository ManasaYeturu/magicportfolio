import type {
  AcceptAiSuggestionResponse,
  AiSuggestionResponse,
  AiSuggestionsListResponse,
  AiSuggestRequest,
  ContentSuggestionDto,
} from "@magicportfolio/contracts";
import { defineStore } from "pinia";
import { ref } from "vue";
import { apiRequest, ApiClientError } from "../lib/api";

export const useAiStore = defineStore("ai", () => {
  const suggestions = ref<ContentSuggestionDto[]>([]);
  const notConfigured = ref(false);
  const generating = ref(false);
  const reviewingId = ref<string | null>(null);

  async function fetchSuggestions(portfolioId: string): Promise<void> {
    const res = await apiRequest<AiSuggestionsListResponse>(
      `/api/v1/portfolios/${portfolioId}/ai/suggestions`
    );
    suggestions.value = res.suggestions;
  }

  async function requestSuggestion(
    portfolioId: string,
    payload: AiSuggestRequest
  ): Promise<ContentSuggestionDto | null> {
    generating.value = true;
    notConfigured.value = false;
    try {
      const res = await apiRequest<AiSuggestionResponse>(
        `/api/v1/portfolios/${portfolioId}/ai/suggest`,
        {
          method: "POST",
          body: payload,
        }
      );
      suggestions.value.unshift(res.suggestion);
      return res.suggestion;
    } catch (error) {
      if (
        error instanceof ApiClientError &&
        error.status === 503 &&
        error.code === "AI_NOT_CONFIGURED"
      ) {
        notConfigured.value = true;
        return null;
      }
      throw error;
    } finally {
      generating.value = false;
    }
  }

  async function acceptSuggestion(
    portfolioId: string,
    suggestionId: string,
    editedText?: string,
    editedItems?: string[]
  ): Promise<AcceptAiSuggestionResponse> {
    reviewingId.value = suggestionId;
    try {
      const res = await apiRequest<AcceptAiSuggestionResponse>(
        `/api/v1/portfolios/${portfolioId}/ai/suggestions/${suggestionId}/accept`,
        {
          method: "POST",
          body: {
            ...(editedText !== undefined ? { editedText } : {}),
            ...(editedItems !== undefined ? { editedItems } : {}),
          },
        }
      );
      suggestions.value = suggestions.value.filter((s) => s.id !== suggestionId);
      return res;
    } finally {
      reviewingId.value = null;
    }
  }

  async function rejectSuggestion(
    portfolioId: string,
    suggestionId: string
  ): Promise<void> {
    reviewingId.value = suggestionId;
    try {
      await apiRequest<AiSuggestionResponse>(
        `/api/v1/portfolios/${portfolioId}/ai/suggestions/${suggestionId}/reject`,
        { method: "POST" }
      );
      suggestions.value = suggestions.value.filter((s) => s.id !== suggestionId);
    } finally {
      reviewingId.value = null;
    }
  }

  return {
    suggestions,
    notConfigured,
    generating,
    reviewingId,
    fetchSuggestions,
    requestSuggestion,
    acceptSuggestion,
    rejectSuggestion,
  };
});
