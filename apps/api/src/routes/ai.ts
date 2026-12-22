import {
  AcceptAiSuggestionRequestSchema,
  AcceptAiSuggestionResponseSchema,
  AiSuggestionResponseSchema,
  AiSuggestionsListResponseSchema,
  AiSuggestRequestSchema,
} from "@magicportfolio/contracts";
import { Router } from "express";
import { z } from "zod";
import { requireAuth, requireVerifiedEmail } from "../middleware/auth.js";
import { aiRateLimiter } from "../middleware/rateLimit.js";
import { validateBody } from "../middleware/validate.js";
import {
  acceptAiSuggestion,
  createAiSuggestionForPortfolio,
  listPendingAiSuggestions,
  rejectAiSuggestion,
} from "../services/ai.js";
import { AppError } from "../utils/errors.js";

const UuidSchema = z.string().uuid();

function parseUuid(raw: string | string[] | undefined, label: string): string {
  const value = Array.isArray(raw) ? raw[0] : raw;
  const parsed = UuidSchema.safeParse(value);
  if (!parsed.success) {
    throw new AppError(400, "VALIDATION_ERROR", `Invalid ${label}.`);
  }
  return parsed.data;
}

function getParam(
  params: Record<string, string | string[] | undefined>,
  key: string
): string | string[] | undefined {
  return params[key];
}

export function createAiRouter(): Router {
  const router = Router({ mergeParams: true });

  router.use(requireAuth, requireVerifiedEmail);

  router.get("/suggestions", async (req, res) => {
    const portfolioId = parseUuid(
      getParam(req.params, "portfolioId"),
      "portfolio ID"
    );
    const suggestions = await listPendingAiSuggestions(
      req.auth!.user.id,
      portfolioId
    );
    res.status(200).json(AiSuggestionsListResponseSchema.parse({ suggestions }));
  });

  router.post(
    "/suggest",
    aiRateLimiter,
    validateBody(AiSuggestRequestSchema),
    async (req, res) => {
      const portfolioId = parseUuid(
        getParam(req.params, "portfolioId"),
        "portfolio ID"
      );
      const suggestion = await createAiSuggestionForPortfolio(
        req.auth!.user.id,
        portfolioId,
        req.body
      );
      res.status(201).json(AiSuggestionResponseSchema.parse({ suggestion }));
    }
  );

  router.post(
    "/suggestions/:suggestionId/accept",
    validateBody(AcceptAiSuggestionRequestSchema),
    async (req, res) => {
      const portfolioId = parseUuid(
        getParam(req.params, "portfolioId"),
        "portfolio ID"
      );
      const suggestionId = parseUuid(
        getParam(req.params, "suggestionId"),
        "suggestion ID"
      );
      const result = await acceptAiSuggestion(
        req.auth!.user.id,
        portfolioId,
        suggestionId,
        req.body
      );
      res.status(200).json(AcceptAiSuggestionResponseSchema.parse(result));
    }
  );

  router.post("/suggestions/:suggestionId/reject", async (req, res) => {
    const portfolioId = parseUuid(
      getParam(req.params, "portfolioId"),
      "portfolio ID"
    );
    const suggestionId = parseUuid(
      getParam(req.params, "suggestionId"),
      "suggestion ID"
    );
    const suggestion = await rejectAiSuggestion(
      req.auth!.user.id,
      portfolioId,
      suggestionId
    );
    res.status(200).json(AiSuggestionResponseSchema.parse({ suggestion }));
  });

  return router;
}
