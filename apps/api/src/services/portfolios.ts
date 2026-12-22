import { randomBytes } from "node:crypto";
import type {
  CreatePortfolioRequest,
  PortfolioStats,
  PortfolioSummary,
  UpdatePortfolioRequest,
} from "@magicportfolio/contracts";
import { PortfolioStatus, Prisma, type Portfolio } from "@prisma/client";
import { prisma } from "../db/prisma.js";
import { AppError } from "../utils/errors.js";

function toPortfolioSummary(portfolio: Portfolio): PortfolioSummary {
  return {
    id: portfolio.id,
    title: portfolio.title ?? null,
    slug: portfolio.slug,
    status: portfolio.status,
    templateKey: portfolio.templateKey ?? null,
    version: portfolio.version,
    publishedAt: portfolio.publishedAt
      ? portfolio.publishedAt.toISOString()
      : null,
    createdAt: portfolio.createdAt.toISOString(),
    updatedAt: portfolio.updatedAt.toISOString(),
  };
}

function generateAutoSlug(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  const suffix = randomBytes(3).toString("hex");
  return base.length >= 3 ? `${base}-${suffix}` : `portfolio-${suffix}`;
}

function isUniqueConstraintError(error: unknown, field: string): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) {
    return false;
  }
  if (error.code !== "P2002") {
    return false;
  }
  const target = error.meta?.target;
  return Array.isArray(target) ? target.includes(field) : true;
}

export async function listUserPortfolios(userId: string): Promise<{
  portfolios: PortfolioSummary[];
  stats: PortfolioStats;
}> {
  const rows = await prisma.portfolio.findMany({
    where: { userId },
    orderBy: { updatedAt: "desc" },
  });

  const portfolios = rows.map(toPortfolioSummary);
  const stats: PortfolioStats = {
    total: portfolios.length,
    drafts: portfolios.filter((p) => p.status === PortfolioStatus.DRAFT).length,
    published: portfolios.filter((p) => p.status === PortfolioStatus.PUBLISHED)
      .length,
  };

  return { portfolios, stats };
}

export async function createUserPortfolio(
  userId: string,
  input: CreatePortfolioRequest
): Promise<PortfolioSummary> {
  if (input.templateKey) {
    const template = await prisma.portfolioTemplate.findFirst({
      where: {
        key: input.templateKey,
        active: true,
      },
      select: { key: true },
    });

    if (!template) {
      throw new AppError(
        400,
        "INVALID_TEMPLATE",
        "Selected portfolio template is not available."
      );
    }
  }

  const slug = input.slug ?? generateAutoSlug(input.title);

  try {
    const created = await prisma.portfolio.create({
      data: {
        userId,
        title: input.title,
        slug,
        templateKey: input.templateKey ?? null,
        status: PortfolioStatus.DRAFT,
      },
    });
    return toPortfolioSummary(created);
  } catch (error) {
    if (isUniqueConstraintError(error, "slug")) {
      throw new AppError(
        409,
        "SLUG_ALREADY_IN_USE",
        "This portfolio URL slug is already taken."
      );
    }
    throw error;
  }
}

export async function updateUserPortfolio(
  userId: string,
  portfolioId: string,
  input: UpdatePortfolioRequest
): Promise<PortfolioSummary> {
  const existing = await prisma.portfolio.findFirst({
    where: {
      id: portfolioId,
      userId,
    },
  });

  if (!existing) {
    throw new AppError(404, "PORTFOLIO_NOT_FOUND", "Portfolio not found.");
  }

  try {
    const updated = await prisma.portfolio.update({
      where: { id: existing.id },
      data: {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.slug !== undefined ? { slug: input.slug } : {}),
      },
    });
    return toPortfolioSummary(updated);
  } catch (error) {
    if (isUniqueConstraintError(error, "slug")) {
      throw new AppError(
        409,
        "SLUG_ALREADY_IN_USE",
        "This portfolio URL slug is already taken."
      );
    }
    throw error;
  }
}

export async function deleteUserPortfolio(
  userId: string,
  portfolioId: string
): Promise<void> {
  const deleted = await prisma.portfolio.deleteMany({
    where: {
      id: portfolioId,
      userId,
    },
  });

  if (deleted.count === 0) {
    throw new AppError(404, "PORTFOLIO_NOT_FOUND", "Portfolio not found.");
  }
}

export async function setPortfolioPublishState(
  userId: string,
  portfolioId: string,
  publish: boolean
): Promise<PortfolioSummary> {
  const existing = await prisma.portfolio.findFirst({
    where: { id: portfolioId, userId },
  });
  if (!existing) {
    throw new AppError(404, "PORTFOLIO_NOT_FOUND", "Portfolio not found.");
  }

  const updated = await prisma.portfolio.update({
    where: { id: existing.id },
    data: {
      status: publish ? PortfolioStatus.PUBLISHED : PortfolioStatus.DRAFT,
      publishedAt: publish ? existing.publishedAt ?? new Date() : null,
    },
  });

  return toPortfolioSummary(updated);
}
