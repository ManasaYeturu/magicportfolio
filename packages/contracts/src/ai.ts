import { z } from "zod";
import { WebsiteSectionKeySchema } from "./editor.js";

export const AiSuggestionActionSchema = z.enum([
  "improve_summary",
  "improve_project",
  "improve_experience",
  "recommend_skills",
  "improve_grammar",
]);

export type AiSuggestionAction = z.infer<typeof AiSuggestionActionSchema>;

export const SuggestionStatusSchema = z.enum([
  "PENDING",
  "ACCEPTED",
  "REJECTED",
]);

export type SuggestionStatus = z.infer<typeof SuggestionStatusSchema>;

export const AiSuggestRequestSchema = z.object({
  action: AiSuggestionActionSchema,
  sectionKey: WebsiteSectionKeySchema,
  targetIndex: z.number().int().min(0).max(50).optional(),
  inputText: z
    .string()
    .trim()
    .min(1, "Please provide text to analyze.")
    .max(5000),
  contextHeadline: z.string().trim().max(200).optional(),
});

export type AiSuggestRequest = z.infer<typeof AiSuggestRequestSchema>;

export const AiSuggestionContentSchema = z.object({
  action: AiSuggestionActionSchema,
  sectionKey: WebsiteSectionKeySchema,
  targetIndex: z.number().int().min(0).max(50).optional(),
  originalText: z.string().max(5000),
  suggestedText: z.string().max(5000),
  originalItems: z.array(z.string().max(80)).max(100).optional(),
  suggestedItems: z.array(z.string().max(80)).max(50).optional(),
});

export type AiSuggestionContent = z.infer<typeof AiSuggestionContentSchema>;

export const ContentSuggestionDtoSchema = z.object({
  id: z.string().uuid(),
  portfolioId: z.string().uuid(),
  sectionKey: WebsiteSectionKeySchema,
  status: SuggestionStatusSchema,
  content: AiSuggestionContentSchema,
  createdAt: z.string().datetime(),
  reviewedAt: z.string().datetime().nullable(),
});

export type ContentSuggestionDto = z.infer<typeof ContentSuggestionDtoSchema>;

export const AiSuggestionResponseSchema = z.object({
  suggestion: ContentSuggestionDtoSchema,
});

export type AiSuggestionResponse = z.infer<typeof AiSuggestionResponseSchema>;

export const AiSuggestionsListResponseSchema = z.object({
  suggestions: z.array(ContentSuggestionDtoSchema),
});

export type AiSuggestionsListResponse = z.infer<
  typeof AiSuggestionsListResponseSchema
>;

export const AcceptAiSuggestionRequestSchema = z.object({
  editedText: z.string().trim().max(5000).optional(),
  editedItems: z.array(z.string().trim().min(1).max(80)).max(50).optional(),
});

export type AcceptAiSuggestionRequest = z.infer<
  typeof AcceptAiSuggestionRequestSchema
>;

export const AcceptAiSuggestionResponseSchema = z.object({
  suggestion: ContentSuggestionDtoSchema,
  portfolioVersion: z.number().int(),
});

export type AcceptAiSuggestionResponse = z.infer<
  typeof AcceptAiSuggestionResponseSchema
>;
