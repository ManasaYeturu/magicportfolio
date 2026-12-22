import {
  CreateExportRequestSchema,
  ExportJobResponseSchema,
  ExportListResponseSchema,
} from "@magicportfolio/contracts";
import { Router } from "express";
import { z } from "zod";
import { requireAuth, requireVerifiedEmail } from "../middleware/auth.js";
import { validateBody } from "../middleware/validate.js";
import {
  createPortfolioExport,
  downloadPortfolioExport,
  listPortfolioExports,
} from "../services/exports.js";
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

export function createExportsRouter(): Router {
  const router = Router();

  router.get(
    "/portfolios/:portfolioId/exports",
    requireAuth,
    requireVerifiedEmail,
    async (req, res) => {
      const portfolioId = parseUuid(req.params.portfolioId, "portfolio ID");
      const exports = await listPortfolioExports(req.auth!.user.id, portfolioId);
      res.status(200).json(ExportListResponseSchema.parse({ exports }));
    }
  );

  router.post(
    "/portfolios/:portfolioId/exports",
    requireAuth,
    requireVerifiedEmail,
    validateBody(CreateExportRequestSchema),
    async (req, res) => {
      const portfolioId = parseUuid(req.params.portfolioId, "portfolio ID");
      const exportJob = await createPortfolioExport(
        req.auth!.user.id,
        portfolioId,
        req.body.format
      );
      res.status(201).json(ExportJobResponseSchema.parse({ exportJob }));
    }
  );

  router.get(
    "/exports/:exportId/download",
    requireAuth,
    requireVerifiedEmail,
    async (req, res) => {
      const exportId = parseUuid(req.params.exportId, "export ID");
      const { buffer, contentType, filename } = await downloadPortfolioExport(
        req.auth!.user.id,
        exportId
      );

      res.setHeader("Content-Type", contentType);
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="${filename}"`
      );
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Cache-Control", "no-store");
      res.status(200).send(buffer);
    }
  );

  return router;
}
