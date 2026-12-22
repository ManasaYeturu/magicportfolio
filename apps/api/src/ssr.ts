import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { PortfolioEditorDetail } from "@magicportfolio/contracts";
import type { Express, NextFunction, Request, Response } from "express";
import express from "express";
import { env } from "./config/env.js";
import { getPublishedPortfolioBySlug } from "./services/publishing.js";

const webRoot = fileURLToPath(new URL("../../web/", import.meta.url));

type SsrModule = {
  render: (
    url: string,
    input?: {
      publicPortfolio?: PortfolioEditorDetail | null;
      canonicalUrl?: string;
    }
  ) => Promise<
    | string
    | {
        html: string;
        headTags: string;
        stateScript: string;
      }
  >;
};

async function resolvePublicContext(req: Request): Promise<{
  isPublicRoute: boolean;
  publicPortfolio: PortfolioEditorDetail | null;
  statusCode: number;
  canonicalUrl?: string;
}> {
  const match = req.path.match(/^\/p\/([^/]+)$/);
  if (!match) {
    return { isPublicRoute: false, publicPortfolio: null, statusCode: 200 };
  }

  const slug = decodeURIComponent(match[1]);
  const publicPortfolio = await getPublishedPortfolioBySlug(slug);
  if (!publicPortfolio) {
    return { isPublicRoute: true, publicPortfolio: null, statusCode: 404 };
  }

  const canonicalUrl = `${env.appUrl.replace(/\/+$/, "")}/p/${encodeURIComponent(publicPortfolio.slug)}`;
  return {
    isPublicRoute: true,
    publicPortfolio,
    statusCode: 200,
    canonicalUrl,
  };
}

async function sendRenderedPage(
  req: Request,
  res: Response,
  template: string,
  render: SsrModule["render"]
) {
  const ctx = await resolvePublicContext(req);
  const rendered = await render(req.originalUrl, {
    publicPortfolio: ctx.publicPortfolio,
    canonicalUrl: ctx.canonicalUrl,
  });

  const result =
    typeof rendered === "string"
      ? { html: rendered, headTags: "", stateScript: "" }
      : rendered;

  let finalHtml = template.replace("<!--ssr-outlet-->", result.html);
  if (result.headTags) {
    finalHtml = finalHtml.replace(
      "<title>MagicPortfolio</title>",
      result.headTags
    );
  }
  if (result.stateScript) {
    finalHtml = finalHtml.replace("</head>", `${result.stateScript}\n  </head>`);
  }

  res.status(ctx.statusCode).type("html").send(finalHtml);
}

export async function attachSsr(app: Express): Promise<void> {
  if (process.env.NODE_ENV === "development") {
    const { createServer } = await import("vite");
    const vite = await createServer({
      root: webRoot,
      configFile: path.resolve(webRoot, "vite.config.ts"),
      server: { middlewareMode: true },
      appType: "custom",
    });
    app.use(vite.middlewares);
    app.use(async (req: Request, res: Response, next: NextFunction) => {
      if (req.method !== "GET" || req.path.startsWith("/api/")) {
        next();
        return;
      }
      try {
        const source = await readFile(
          path.resolve(webRoot, "index.html"),
          "utf8"
        );
        const template = await vite.transformIndexHtml(req.originalUrl, source);
        const { render } = (await vite.ssrLoadModule(
          "/src/entry-server.ts"
        )) as SsrModule;
        await sendRenderedPage(req, res, template, render);
      } catch (error) {
        vite.ssrFixStacktrace(error as Error);
        next(error);
      }
    });
    return;
  }

  const clientDirectory = path.resolve(webRoot, "dist/client");
  const serverEntry = path.resolve(webRoot, "dist/server/entry-server.js");
  const htmlTemplate = path.resolve(clientDirectory, "index.html");
  app.use(express.static(clientDirectory, { index: false }));

  app.use(async (req: Request, res: Response, next: NextFunction) => {
    if (req.method !== "GET" || req.path.startsWith("/api/")) {
      next();
      return;
    }
    try {
      const template = await readFile(htmlTemplate, "utf8");
      const moduleUrl = pathToFileURL(serverEntry).href;
      const { render } = (await import(moduleUrl)) as SsrModule;
      await sendRenderedPage(req, res, template, render);
    } catch (error) {
      next(error);
    }
  });
}
