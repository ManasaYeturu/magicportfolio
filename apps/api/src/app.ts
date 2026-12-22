import cookieParser from "cookie-parser";
import cors from "cors";
import express, { type NextFunction, type Request, type Response } from "express";
import helmet from "helmet";
import { HealthResponseSchema } from "@magicportfolio/contracts";
import { env, isAllowedWebOrigin } from "./config/env.js";
import { prisma } from "./db/prisma.js";
import { csrfProtection, issueCsrfToken } from "./middleware/csrf.js";
import { createAiRouter } from "./routes/ai.js";
import { createAssetsRouter } from "./routes/assets.js";
import { createAuthRouter } from "./routes/auth.js";
import { createExportsRouter } from "./routes/exports.js";
import { createImportsRouter } from "./routes/imports.js";
import { createPortfoliosRouter } from "./routes/portfolios.js";
import { createPublicPortfoliosRouter } from "./routes/publicPortfolios.js";
import { createTemplatesRouter } from "./routes/templates.js";
import { AppError } from "./utils/errors.js";

export function createApiApp() {
  const app = express();
  app.disable("x-powered-by");
  if (env.isProduction) {
    app.set("trust proxy", 1);
  }
  app.use(
    helmet({
      contentSecurityPolicy: env.isProduction ? undefined : false,
    })
  );
  app.use(
    cors({
      origin: (requestOrigin, callback) => {
        if (isAllowedWebOrigin(requestOrigin)) {
          callback(null, requestOrigin);
          return;
        }
        callback(null, false);
      },
      credentials: true,
      methods: ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "X-CSRF-Token"],
      maxAge: 600,
    })
  );
  app.use(express.json({ limit: "1mb" }));
  app.use(cookieParser());
  app.use("/api/v1", csrfProtection);

  app.get("/api/v1/health", (_req, res) => {
    res.json(HealthResponseSchema.parse({ status: "ok" }));
  });

  app.get("/api/v1/health/ready", async (_req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      res.json({ status: "ready" });
    } catch {
      res.status(503).json({
        error: { code: "DATABASE_UNAVAILABLE", message: "Database unavailable." },
      });
    }
  });

  app.get("/api/v1/security/csrf", issueCsrfToken);
  app.use("/api/v1/auth", createAuthRouter());
  app.use("/api/v1/templates", createTemplatesRouter());
  app.use("/api/v1/portfolios", createPortfoliosRouter());
  app.use("/api/v1/portfolios/:portfolioId/ai", createAiRouter());
  app.use("/api/v1/imports", createImportsRouter());
  app.use("/api/v1/assets", createAssetsRouter());
  app.use("/api/v1", createExportsRouter());
  app.use(createPublicPortfoliosRouter());

  app.use(
    "/api",
    (error: unknown, _req: Request, res: Response, next: NextFunction) => {
      if (res.headersSent) {
        next(error);
        return;
      }
      if (error instanceof AppError) {
        res.status(error.statusCode).json({
          error: {
            code: error.code,
            message: error.message,
            ...(error.details ? { details: error.details } : {}),
          },
        });
        return;
      }
      console.error("Unhandled API error:", error);
      res.status(500).json({
        error: { code: "INTERNAL_ERROR", message: "Internal server error." },
      });
    }
  );

  return app;
}
