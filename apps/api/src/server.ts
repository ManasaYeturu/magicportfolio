import type { NextFunction, Request, Response } from "express";
import { createApiApp } from "./app.js";
import { env } from "./config/env.js";
import { prisma } from "./db/prisma.js";
import { attachSsr } from "./ssr.js";

async function startServer() {
  const app = createApiApp();
  await attachSsr(app);

  app.use((_req, res) => {
    res.status(404).json({
      error: { code: "NOT_FOUND", message: "Route not found." },
    });
  });

  app.use(
    (error: Error, _req: Request, res: Response, _next: NextFunction) => {
      if (!res.headersSent) {
        console.error("Unhandled request error:", error);
        res.status(500).json({
          error: { code: "INTERNAL_ERROR", message: "Internal server error." },
        });
      }
    }
  );

  const host =
    env.isProduction || Boolean(process.env.RENDER) ? "0.0.0.0" : "127.0.0.1";
  const server = app.listen(env.apiPort, host, () => {
    console.log(`MagicPortfolio API listening on http://${host}:${env.apiPort}`);
  });

  const shutdown = () => {
    server.close(() => {
      void prisma.$disconnect().finally(() => process.exit(0));
    });
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
}

startServer().catch((error: unknown) => {
  console.error("Failed to start MagicPortfolio API:", error);
  process.exitCode = 1;
});
