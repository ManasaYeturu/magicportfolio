import {
  PortfolioSlugSchema,
  type PortfolioEditorDetail,
} from "@magicportfolio/contracts";
import { PortfolioStatus } from "@prisma/client";
import { prisma } from "../db/prisma.js";
import { AppError } from "../utils/errors.js";
import { toEditorDetail } from "./editor.js";
import { storage } from "./storage.js";

export async function getPublishedPortfolioBySlug(
  rawSlug: string
): Promise<PortfolioEditorDetail | null> {
  const parsedSlug = PortfolioSlugSchema.safeParse(rawSlug);
  if (!parsedSlug.success) {
    return null;
  }

  const portfolio = await prisma.portfolio.findFirst({
    where: {
      slug: parsedSlug.data,
      status: PortfolioStatus.PUBLISHED,
    },
    include: {
      sections: {
        where: { visible: true },
        orderBy: { position: "asc" },
      },
    },
  });

  if (!portfolio) {
    return null;
  }

  return toEditorDetail(portfolio, portfolio.sections);
}

function isAssetReferencedInPortfolioDetail(
  assetId: string,
  detail: PortfolioEditorDetail
): boolean {
  if (detail.theme.background.imageAssetId === assetId) {
    return true;
  }
  for (const sec of detail.sections) {
    if (sec.content.avatarAssetId === assetId) {
      return true;
    }
    if (Array.isArray(sec.content.items)) {
      for (const item of sec.content.items) {
        if (
          item &&
          typeof item === "object" &&
          (item as Record<string, unknown>).imageAssetId === assetId
        ) {
          return true;
        }
      }
    }
  }
  return false;
}

export async function getPublishedPortfolioAsset(
  rawSlug: string,
  assetId: string
): Promise<{ mimeType: string; buffer: Buffer }> {
  const detail = await getPublishedPortfolioBySlug(rawSlug);
  if (!detail || !isAssetReferencedInPortfolioDetail(assetId, detail)) {
    throw new AppError(404, "ASSET_NOT_FOUND", "Asset not found.");
  }

  const asset = await prisma.asset.findUnique({
    where: { id: assetId },
  });
  if (!asset) {
    throw new AppError(404, "ASSET_NOT_FOUND", "Asset not found.");
  }

  const buffer = await storage.getObject(asset.storageKey);
  return { mimeType: asset.mimeType, buffer };
}
