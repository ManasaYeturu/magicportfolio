import { randomUUID } from "node:crypto";
import {
  normalizeSectionKey,
  type ExportFormat,
  type ExportJobSummary,
  type PortfolioEditorDetail,
} from "@magicportfolio/contracts";
import {
  ExportFormat as PrismaExportFormat,
  ExportStatus,
  type ExportJob,
} from "@prisma/client";
import JSZip from "jszip";
import PDFDocument from "pdfkit";
import { prisma } from "../db/prisma.js";
import { AppError } from "../utils/errors.js";
import { getPortfolioForEditor } from "./editor.js";
import { storage } from "./storage.js";

const EXPORT_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

function toExportSummary(job: ExportJob): ExportJobSummary {
  const isReady =
    job.status === ExportStatus.READY &&
    job.expiresAt !== null &&
    job.expiresAt.getTime() > Date.now();

  return {
    id: job.id,
    portfolioId: job.portfolioId,
    format: job.format,
    status:
      job.status === ExportStatus.READY && !isReady
        ? ExportStatus.EXPIRED
        : job.status,
    errorCode: job.errorCode ?? null,
    expiresAt: job.expiresAt ? job.expiresAt.toISOString() : null,
    createdAt: job.createdAt.toISOString(),
    completedAt: job.completedAt ? job.completedAt.toISOString() : null,
    downloadUrl: isReady ? `/api/v1/exports/${job.id}/download` : null,
  };
}

function escapeHtml(raw: unknown): string {
  const str = typeof raw === "string" ? raw : "";
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function safeHref(raw: unknown): string {
  if (typeof raw !== "string" || !raw.trim()) return "";
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === "http:" || parsed.protocol === "https:"
      ? escapeHtml(parsed.toString())
      : "";
  } catch {
    return "";
  }
}

function buildStaticCss(detail: PortfolioEditorDetail): string {
  const c = detail.theme.colors;
  return `
:root {
  --bg: ${c.pageBg};
  --surface: ${c.surfaceBg};
  --accent: ${c.accent};
  --heading: ${c.headingText};
  --body: ${c.bodyText};
  --btn-bg: ${c.buttonBg};
  --btn-text: ${c.buttonText};
  --border: ${c.border};
}
* { box-sizing: border-box; }
body {
  margin: 0;
  background: var(--bg);
  color: var(--body);
  font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
  line-height: ${detail.theme.typography.lineHeight};
}
.container { max-width: 64rem; margin: 0 auto; padding: 2rem 1.25rem; }
header { border-bottom: 1px solid var(--border); padding-bottom: 1.5rem; margin-bottom: 2rem; }
h1, h2, h3 { color: var(--heading); margin-top: 0; }
h2 { color: var(--accent); margin-top: 2rem; }
.card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 0.75rem;
  padding: 1.25rem;
  margin-bottom: 1rem;
}
.pills { display: flex; flex-wrap: wrap; gap: 0.5rem; list-style: none; padding: 0; }
.pill { border: 1px solid var(--border); background: var(--surface); padding: 0.25rem 0.7rem; border-radius: 999px; font-size: 0.875rem; }
a { color: var(--accent); }
footer { border-top: 1px solid var(--border); margin-top: 3rem; padding-top: 1.25rem; font-size: 0.875rem; }
`.trim();
}

function buildStaticHtml(
  detail: PortfolioEditorDetail,
  externalCssHref?: string
): string {
  const visible = detail.sections.filter((s) => s.visible);
  const hero = visible.find((s) => normalizeSectionKey(s.key) === "hero");
  const heroName = escapeHtml(hero?.content.fullName || detail.title || "Portfolio");
  const heroHeadline = escapeHtml(hero?.content.headline || "");
  const heroTagline = escapeHtml(hero?.content.tagline || "");

  const sectionsHtml = visible
    .filter((s) => normalizeSectionKey(s.key) !== "hero")
    .map((sec) => {
      const key = normalizeSectionKey(sec.key);
      const title = escapeHtml(sec.title);
      if (key === "about") {
        return `<section id="about"><h2>${title}</h2><div class="card"><p>${escapeHtml(sec.content.text)}</p></div></section>`;
      }
      if (key === "skills") {
        const items = Array.isArray(sec.content.items) ? sec.content.items : [];
        return `<section id="skills"><h2>${title}</h2><ul class="pills">${items.map((s) => `<li class="pill">${escapeHtml(s)}</li>`).join("")}</ul></section>`;
      }
      if (key === "projects") {
        const items = Array.isArray(sec.content.items) ? sec.content.items : [];
        return `<section id="projects"><h2>${title}</h2>${items
          .map((p: Record<string, unknown>) => {
            const href = safeHref(p.url);
            return `<article class="card"><h3>${escapeHtml(p.name)}</h3><p>${escapeHtml(p.description)}</p>${href ? `<a href="${href}" target="_blank" rel="noopener noreferrer">Visit ↗</a>` : ""}</article>`;
          })
          .join("")}</section>`;
      }
      if (key === "links") {
        const items = Array.isArray(sec.content.items) ? sec.content.items : [];
        return `<section id="links"><h2>${title}</h2><div class="pills">${items
          .map((l: Record<string, unknown>) => {
            const href = safeHref(l.url);
            return href
              ? `<a class="pill" href="${href}" target="_blank" rel="noopener noreferrer">${escapeHtml(l.label || l.url)}</a>`
              : "";
          })
          .join("")}</div></section>`;
      }
      const items = Array.isArray(sec.content.items) ? sec.content.items : [];
      return `<section id="${escapeHtml(key)}"><h2>${title}</h2>${items
        .map(
          (item: Record<string, unknown>) =>
            `<article class="card"><p>${escapeHtml(
              item.role ||
                item.title ||
                item.institution ||
                item.name ||
                item.author ||
                ""
            )}</p><p>${escapeHtml(
              item.description || item.quote || item.degree || item.issuer || ""
            )}</p></article>`
        )
        .join("")}</section>`;
    })
    .join("\n");

  const styleBlock = externalCssHref
    ? `<link rel="stylesheet" href="${escapeHtml(externalCssHref)}" />`
    : `<style>\n${buildStaticCss(detail)}\n</style>`;

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${heroName}</title>
    ${styleBlock}
  </head>
  <body>
    <div class="container">
      <header>
        <h1>${heroName}</h1>
        ${heroHeadline ? `<p><strong>${heroHeadline}</strong></p>` : ""}
        ${heroTagline ? `<p>${heroTagline}</p>` : ""}
      </header>
      <main>
        ${sectionsHtml}
      </main>
      <footer>
        <p>© ${new Date().getFullYear()} ${heroName} · Built with MagicPortfolio</p>
      </footer>
    </div>
  </body>
</html>`;
}

async function buildZipBuffer(detail: PortfolioEditorDetail): Promise<Buffer> {
  const zip = new JSZip();
  zip.file("styles.css", buildStaticCss(detail));
  zip.file("index.html", buildStaticHtml(detail, "./styles.css"));
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}

async function buildPdfBuffer(detail: PortfolioEditorDetail): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 50 });
    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const visible = detail.sections.filter((s) => s.visible);
    const hero = visible.find((s) => normalizeSectionKey(s.key) === "hero");
    const heroName = String(
      hero?.content.fullName || detail.title || "MagicPortfolio"
    );
    const headline = String(hero?.content.headline || "");

    doc.fontSize(22).text(heroName);
    if (headline) {
      doc.fontSize(13).fillColor("#475569").text(headline);
    }
    doc.moveDown();

    for (const sec of visible) {
      const key = normalizeSectionKey(sec.key);
      if (key === "hero") continue;
      doc.fontSize(14).fillColor("#0f172a").text(sec.title);
      doc.moveDown(0.3);

      if (key === "about") {
        doc.fontSize(11).fillColor("#334155").text(String(sec.content.text || ""));
      } else if (key === "skills" && Array.isArray(sec.content.items)) {
        doc
          .fontSize(11)
          .fillColor("#334155")
          .text(sec.content.items.join(", "));
      } else if (Array.isArray(sec.content.items)) {
        for (const item of sec.content.items as Array<Record<string, unknown>>) {
          const heading = String(
            item.name ||
              item.role ||
              item.title ||
              item.institution ||
              item.author ||
              ""
          );
          const body = String(
            item.description || item.quote || item.degree || item.url || ""
          );
          if (heading) doc.fontSize(11).fillColor("#0f172a").text(heading);
          if (body) doc.fontSize(10).fillColor("#334155").text(body);
          doc.moveDown(0.3);
        }
      }
      doc.moveDown(0.8);
    }

    doc.end();
  });
}

export async function createPortfolioExport(
  userId: string,
  portfolioId: string,
  format: ExportFormat
): Promise<ExportJobSummary> {
  const detail = await getPortfolioForEditor(userId, portfolioId);

  const job = await prisma.exportJob.create({
    data: {
      userId,
      portfolioId,
      format: format as PrismaExportFormat,
      status: ExportStatus.PROCESSING,
    },
  });

  try {
    let buffer: Buffer;
    let ext: string;

    if (format === "HTML") {
      buffer = Buffer.from(buildStaticHtml(detail), "utf8");
      ext = "html";
    } else if (format === "ZIP") {
      buffer = await buildZipBuffer(detail);
      ext = "zip";
    } else {
      buffer = await buildPdfBuffer(detail);
      ext = "pdf";
    }

    const storageKey = `users/${userId}/exports/${randomUUID()}.${ext}`;
    await storage.putObject(storageKey, buffer);

    const now = new Date();
    const updated = await prisma.exportJob.update({
      where: { id: job.id },
      data: {
        status: ExportStatus.READY,
        storageKey,
        expiresAt: new Date(now.getTime() + EXPORT_TTL_MS),
        completedAt: now,
      },
    });

    return toExportSummary(updated);
  } catch (error) {
    await prisma.exportJob.update({
      where: { id: job.id },
      data: {
        status: ExportStatus.FAILED,
        errorCode: "EXPORT_GENERATION_FAILED",
      },
    });
    throw error;
  }
}

export async function listPortfolioExports(
  userId: string,
  portfolioId: string
): Promise<ExportJobSummary[]> {
  const portfolio = await prisma.portfolio.findFirst({
    where: { id: portfolioId, userId },
    select: { id: true },
  });
  if (!portfolio) {
    throw new AppError(404, "PORTFOLIO_NOT_FOUND", "Portfolio not found.");
  }

  const jobs = await prisma.exportJob.findMany({
    where: { userId, portfolioId },
    orderBy: { createdAt: "desc" },
    take: 20,
  });

  return jobs.map(toExportSummary);
}

export async function downloadPortfolioExport(
  userId: string,
  exportId: string
): Promise<{
  buffer: Buffer;
  contentType: string;
  filename: string;
}> {
  const job = await prisma.exportJob.findFirst({
    where: { id: exportId, userId },
  });

  if (!job || !job.storageKey) {
    throw new AppError(404, "EXPORT_NOT_FOUND", "Export job not found.");
  }

  if (
    job.status === ExportStatus.EXPIRED ||
    (job.expiresAt && job.expiresAt.getTime() <= Date.now())
  ) {
    if (job.status !== ExportStatus.EXPIRED) {
      await prisma.exportJob.update({
        where: { id: job.id },
        data: { status: ExportStatus.EXPIRED },
      });
    }
    throw new AppError(
      410,
      "EXPORT_EXPIRED",
      "This export download link has expired. Please generate a new export."
    );
  }

  if (job.status !== ExportStatus.READY) {
    throw new AppError(400, "EXPORT_NOT_READY", "Export is not ready.");
  }

  const buffer = await storage.getObject(job.storageKey);
  if (job.format === "HTML") {
    return {
      buffer,
      contentType: "text/html; charset=utf-8",
      filename: "portfolio.html",
    };
  }
  if (job.format === "ZIP") {
    return {
      buffer,
      contentType: "application/zip",
      filename: "portfolio-website.zip",
    };
  }
  return {
    buffer,
    contentType: "application/pdf",
    filename: "portfolio.pdf",
  };
}
