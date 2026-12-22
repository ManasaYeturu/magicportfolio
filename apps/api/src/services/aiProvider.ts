import type { AiSuggestRequest } from "@magicportfolio/contracts";
import { env } from "../config/env.js";
import { AppError } from "../utils/errors.js";

export interface AiProviderResult {
  suggestedText: string;
  suggestedItems?: string[];
}

export interface AiProvider {
  generateSuggestion(input: AiSuggestRequest): Promise<AiProviderResult>;
}

const AI_TIMEOUT_MS = 15_000;
const MAX_AI_RESPONSE_BYTES = 64 * 1024;

let testMockProvider: AiProvider | null = null;

export function setTestAiProvider(provider: AiProvider | null): void {
  if (env.nodeEnv !== "test") {
    throw new Error("Test AI provider can only be set in NODE_ENV=test.");
  }
  testMockProvider = provider;
}

function buildSystemPrompt(action: AiSuggestRequest["action"]): string {
  const base =
    "You are a professional portfolio copy editor. Never invent skills, experience, achievements, companies, or qualifications. Only improve clarity, grammar, and impact using the facts provided by the user. Respond with valid JSON only.";

  if (action === "recommend_skills") {
    return `${base} Return JSON: {"suggestedText": "<brief explanation>", "suggestedItems": ["Skill1", "Skill2"]}. Only recommend skills directly grounded in the user's text.`;
  }
  return `${base} Return JSON: {"suggestedText": "<improved text>"}.`;
}

class OpenAiCompatibleProvider implements AiProvider {
  async generateSuggestion(input: AiSuggestRequest): Promise<AiProviderResult> {
    if (!env.aiApiKey) {
      throw new AppError(
        503,
        "AI_NOT_CONFIGURED",
        "AI features are not configured on this server."
      );
    }

    const endpoint = `${env.aiBaseUrl.replace(/\/+$/, "")}/chat/completions`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), AI_TIMEOUT_MS);

    try {
      const userPrompt = [
        `Action: ${input.action}`,
        input.contextHeadline ? `Role/Headline: ${input.contextHeadline}` : "",
        `Input:\n${input.inputText}`,
      ]
        .filter(Boolean)
        .join("\n\n");

      const response = await fetch(endpoint, {
        method: "POST",
        signal: controller.signal,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${env.aiApiKey}`,
        },
        body: JSON.stringify({
          model: env.aiModel,
          temperature: 0.4,
          max_tokens: 700,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: buildSystemPrompt(input.action) },
            { role: "user", content: userPrompt },
          ],
        }),
      });

      if (!response.ok) {
        throw new AppError(
          502,
          "AI_PROVIDER_ERROR",
          "AI provider returned an error. Please try again later."
        );
      }

      const rawText = await response.text();
      if (Buffer.byteLength(rawText, "utf8") > MAX_AI_RESPONSE_BYTES) {
        throw new AppError(
          502,
          "AI_PROVIDER_ERROR",
          "AI provider response exceeded size limit."
        );
      }

      const payload = JSON.parse(rawText) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const contentStr = payload.choices?.[0]?.message?.content;
      if (!contentStr) {
        throw new AppError(
          502,
          "AI_PROVIDER_ERROR",
          "AI provider returned an empty response."
        );
      }

      const parsed = JSON.parse(contentStr) as {
        suggestedText?: unknown;
        suggestedItems?: unknown;
      };
      const suggestedText =
        typeof parsed.suggestedText === "string"
          ? parsed.suggestedText.trim().slice(0, 5000)
          : "";
      const suggestedItems = Array.isArray(parsed.suggestedItems)
        ? parsed.suggestedItems
            .filter((item): item is string => typeof item === "string")
            .map((s) => s.trim().slice(0, 80))
            .filter(Boolean)
            .slice(0, 30)
        : undefined;

      if (!suggestedText && (!suggestedItems || suggestedItems.length === 0)) {
        throw new AppError(
          502,
          "AI_PROVIDER_ERROR",
          "AI provider returned an unusable suggestion."
        );
      }

      return { suggestedText, suggestedItems };
    } catch (error) {
      if (error instanceof AppError) {
        throw error;
      }
      throw new AppError(
        502,
        "AI_PROVIDER_ERROR",
        "Unable to reach AI provider. Please try again later."
      );
    } finally {
      clearTimeout(timer);
    }
  }
}

const defaultProvider = new OpenAiCompatibleProvider();

export async function generateAiSuggestion(
  input: AiSuggestRequest
): Promise<AiProviderResult> {
  if (env.nodeEnv === "test" && testMockProvider) {
    return testMockProvider.generateSuggestion(input);
  }
  return defaultProvider.generateSuggestion(input);
}
