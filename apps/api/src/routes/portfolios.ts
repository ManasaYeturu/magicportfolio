import {
  CreatePortfolioRequestSchema,
  MessageResponseSchema,
  PortfolioEditorResponseSchema,
  PortfolioEditorSaveRequestSchema,
  PortfolioListResponseSchema,
  PortfolioResponseSchema,
  UpdatePortfolioRequestSchema,
} from "@magicportfolio/contracts";
import { Router } from "express";
import { z } from "zod";
import { requireAuth, requireVerifiedEmail } from "../middleware/auth.js";
import { validateBody } from "../middleware/validate.js";
import {
  getPortfolioForEditor,
  savePortfolioEditor,
} from "../services/editor.js";
import {
  createUserPortfolio,
  deleteUserPortfolio,
  listUserPortfolios,
  setPortfolioPublishState,
  updateUserPortfolio,
} from "../services/portfolios.js";
import { AppError } from "../utils/errors.js";

const UuidParamSchema = z.string().uuid();

function parsePortfolioId(raw: string | string[] | undefined): string {
  const value = Array.isArray(raw) ? raw[0] : raw;
  const parsed = UuidParamSchema.safeParse(value);
  if (!parsed.success) {
    throw new AppError(400, "VALIDATION_ERROR", "Invalid portfolio ID.");
  }
  return parsed.data;
}

export function createPortfoliosRouter(): Router {
  const router = Router();

  router.use(requireAuth, requireVerifiedEmail);

  router.get("/", async (req, res) => {
    const result = await listUserPortfolios(req.auth!.user.id);
    res.status(200).json(PortfolioListResponseSchema.parse(result));
  });

  router.post(
    "/",
    validateBody(CreatePortfolioRequestSchema),
    async (req, res) => {
      const portfolio = await createUserPortfolio(req.auth!.user.id, req.body);
      res.status(201).json(PortfolioResponseSchema.parse({ portfolio }));
    }
  );

  router.get("/:portfolioId", async (req, res) => {
    const portfolioId = parsePortfolioId(req.params.portfolioId);
    const portfolio = await getPortfolioForEditor(req.auth!.user.id, portfolioId);
    res.status(200).json(PortfolioEditorResponseSchema.parse({ portfolio }));
  });

  router.put(
    "/:portfolioId/editor",
    validateBody(PortfolioEditorSaveRequestSchema),
    async (req, res) => {
      const portfolioId = parsePortfolioId(req.params.portfolioId);
      const portfolio = await savePortfolioEditor(
        req.auth!.user.id,
        portfolioId,
        req.body
      );
      res.status(200).json(PortfolioEditorResponseSchema.parse({ portfolio }));
    }
  );

  router.patch(
    "/:portfolioId",
    validateBody(UpdatePortfolioRequestSchema),
    async (req, res) => {
      const portfolioId = parsePortfolioId(req.params.portfolioId);
      const portfolio = await updateUserPortfolio(
        req.auth!.user.id,
        portfolioId,
        req.body
      );
      res.status(200).json(PortfolioResponseSchema.parse({ portfolio }));
    }
  );

  router.delete("/:portfolioId", async (req, res) => {
    const portfolioId = parsePortfolioId(req.params.portfolioId);
    await deleteUserPortfolio(req.auth!.user.id, portfolioId);
    res.status(200).json(
      MessageResponseSchema.parse({
        message: "Portfolio deleted successfully.",
      })
    );
  });

  router.post("/:portfolioId/publish", async (req, res) => {
    const portfolioId = parsePortfolioId(req.params.portfolioId);
    const portfolio = await setPortfolioPublishState(
      req.auth!.user.id,
      portfolioId,
      true
    );
    res.status(200).json(PortfolioResponseSchema.parse({ portfolio }));
  });

  router.post("/:portfolioId/unpublish", async (req, res) => {
    const portfolioId = parsePortfolioId(req.params.portfolioId);
    const portfolio = await setPortfolioPublishState(
      req.auth!.user.id,
      portfolioId,
      false
    );
    res.status(200).json(PortfolioResponseSchema.parse({ portfolio }));
  });

  return router;
}
