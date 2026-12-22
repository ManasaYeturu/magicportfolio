import type {
  ApplyGitHubImportRequest,
  ApplyImportRequest,
  ApplyImportResponse,
  GitHubImportJobResponse,
  ImportJobResponse,
  ImportJobSummary,
  ManualPortfolioProfileRequest,
  MessageResponse,
} from "@magicportfolio/contracts";
import { defineStore } from "pinia";
import { ref } from "vue";
import { apiRequest } from "../lib/api";

export const useImportStore = defineStore("imports", () => {
  const currentJob = ref<ImportJobSummary | null>(null);
  const uploading = ref(false);
  const applying = ref(false);

  async function uploadResume(
    file: File,
    portfolioId?: string
  ): Promise<ImportJobSummary> {
    uploading.value = true;
    try {
      const formData = new FormData();
      formData.append("file", file);
      if (portfolioId) {
        formData.append("portfolioId", portfolioId);
      }

      const data = await apiRequest<ImportJobResponse>(
        "/api/v1/imports/resume",
        {
          method: "POST",
          body: formData,
        }
      );
      currentJob.value = data.importJob;
      return data.importJob;
    } finally {
      uploading.value = false;
    }
  }

  async function applyImport(
    importId: string,
    payload: ApplyImportRequest
  ): Promise<ApplyImportResponse> {
    applying.value = true;
    try {
      const result = await apiRequest<ApplyImportResponse>(
        `/api/v1/imports/${importId}/apply`,
        {
          method: "POST",
          body: payload,
        }
      );
      currentJob.value = null;
      return result;
    } finally {
      applying.value = false;
    }
  }

  async function discardImport(importId: string): Promise<void> {
    await apiRequest<MessageResponse>(`/api/v1/imports/${importId}/discard`, {
      method: "POST",
    });
    currentJob.value = null;
  }

  async function applyManualProfile(
    payload: ManualPortfolioProfileRequest
  ): Promise<ApplyImportResponse> {
    applying.value = true;
    try {
      return await apiRequest<ApplyImportResponse>("/api/v1/imports/manual", {
        method: "POST",
        body: payload,
      });
    } finally {
      applying.value = false;
    }
  }

  async function fetchGitHubPreview(
    username: string,
    portfolioId?: string
  ): Promise<GitHubImportJobResponse> {
    uploading.value = true;
    try {
      return await apiRequest<GitHubImportJobResponse>("/api/v1/imports/github", {
        method: "POST",
        body: {
          username,
          ...(portfolioId ? { portfolioId } : {}),
        },
      });
    } finally {
      uploading.value = false;
    }
  }

  async function applyGitHubImport(
    importId: string,
    payload: ApplyGitHubImportRequest
  ): Promise<ApplyImportResponse> {
    applying.value = true;
    try {
      return await apiRequest<ApplyImportResponse>(
        `/api/v1/imports/github/${importId}/apply`,
        {
          method: "POST",
          body: payload,
        }
      );
    } finally {
      applying.value = false;
    }
  }

  function clearCurrentJob(): void {
    currentJob.value = null;
  }

  return {
    currentJob,
    uploading,
    applying,
    uploadResume,
    applyImport,
    discardImport,
    applyManualProfile,
    fetchGitHubPreview,
    applyGitHubImport,
    clearCurrentJob,
  };
});
