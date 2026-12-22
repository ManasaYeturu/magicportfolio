import type { PortfolioEditorDetail } from "@magicportfolio/contracts";
import { renderToString } from "vue/server-renderer";
import { createApp } from "./app";

export interface SsrRenderInput {
  publicPortfolio?: PortfolioEditorDetail | null;
  canonicalUrl?: string;
}

export interface SsrRenderResult {
  html: string;
  headTags: string;
  stateScript: string;
}

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function buildSeoHeadTags(
  portfolio: PortfolioEditorDetail | null | undefined,
  canonicalUrl?: string
): string {
  if (!portfolio) {
    return "<title>MagicPortfolio</title>";
  }

  const hero = portfolio.sections.find(
    (s) => s.key === "hero" || s.key === "personal"
  );
  const fullName =
    hero && typeof hero.content.fullName === "string"
      ? hero.content.fullName
      : "";
  const headline =
    hero && typeof hero.content.headline === "string"
      ? hero.content.headline
      : "";
  const titleText = portfolio.title || fullName || "MagicPortfolio";
  const descText =
    headline || `${titleText} — Personal portfolio built with MagicPortfolio.`;

  const safeTitle = escapeHtmlAttr(titleText);
  const safeDesc = escapeHtmlAttr(descText);
  const tags = [
    `<title>${safeTitle}</title>`,
    `<meta name="description" content="${safeDesc}" />`,
    `<meta property="og:title" content="${safeTitle}" />`,
    `<meta property="og:description" content="${safeDesc}" />`,
    `<meta property="og:type" content="website" />`,
  ];
  if (canonicalUrl) {
    tags.push(
      `<link rel="canonical" href="${escapeHtmlAttr(canonicalUrl)}" />`
    );
  }
  return tags.join("\n    ");
}

export async function render(
  url: string,
  input: SsrRenderInput = {}
): Promise<SsrRenderResult> {
  const { app, router } = createApp(true, {
    publicPortfolio: input.publicPortfolio ?? null,
  });
  await router.push(url);
  await router.isReady();
  const html = await renderToString(app);
  const headTags = buildSeoHeadTags(input.publicPortfolio, input.canonicalUrl);

  const safeStateJson = JSON.stringify({
    publicPortfolio: input.publicPortfolio ?? null,
  }).replace(/</g, "\\u003c");
  const stateScript = `<script>window.__MAGICPORTFOLIO_STATE__=${safeStateJson};</script>`;

  return { html, headTags, stateScript };
}
