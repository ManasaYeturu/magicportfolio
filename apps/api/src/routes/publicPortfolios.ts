import { PortfolioEditorResponseSchema } from "@magicportfolio/contracts";
import { Router } from "express";
import { z } from "zod";
import {
  getPublishedPortfolioAsset,
  getPublishedPortfolioBySlug,
} from "../services/publishing.js";
import { AppError } from "../utils/errors.js";

const UuidSchema = z.string().uuid();

export function createPublicPortfoliosRouter(): Router {
  const router = Router();

  router.get("/api/v1/public/portfolios/:slug", async (req, res) => {
    const slug = Array.isArray(req.params.slug)
      ? req.params.slug[0]
      : req.params.slug;
    const portfolio = await getPublishedPortfolioBySlug(slug ?? "");
    if (!portfolio) {
      throw new AppError(404, "PORTFOLIO_NOT_FOUND", "Portfolio not found.");
    }
    res.status(200).json(PortfolioEditorResponseSchema.parse({ portfolio }));
  });

  router.get("/p/:slug/assets/:assetId", async (req, res) => {
    const slug = Array.isArray(req.params.slug)
      ? req.params.slug[0]
      : req.params.slug;
    const rawAssetId = Array.isArray(req.params.assetId)
      ? req.params.assetId[0]
      : req.params.assetId;
    const parsedId = UuidSchema.safeParse(rawAssetId);
    if (!parsedId.success) {
      throw new AppError(404, "ASSET_NOT_FOUND", "Asset not found.");
    }

    const { mimeType, buffer } = await getPublishedPortfolioAsset(
      slug ?? "",
      parsedId.data
    );
    res.setHeader("Content-Type", mimeType);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "public, max-age=3600");
    res.status(200).send(buffer);
  });

  return router;
}
