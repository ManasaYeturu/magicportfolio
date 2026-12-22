import { randomUUID } from "node:crypto";
import path from "node:path";
import type { AssetPurpose, AssetSummary } from "@magicportfolio/contracts";
import { AssetPurpose as PrismaAssetPurpose, type Asset } from "@prisma/client";
import { prisma } from "../db/prisma.js";
import { AppError } from "../utils/errors.js";
import { storage } from "./storage.js";

export const MAX_ASSET_SIZE_BYTES = 2 * 1024 * 1024; // 2 MB

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const JPEG_MAGIC = Buffer.from([0xff, 0xd8, 0xff]);
const RIFF_MAGIC = Buffer.from("RIFF");
const WEBP_MAGIC = Buffer.from("WEBP");

function toAssetSummary(asset: Asset): AssetSummary {
  return {
    id: asset.id,
    portfolioId: asset.portfolioId ?? null,
    purpose: asset.purpose,
    originalName: asset.originalName ?? null,
    mimeType: asset.mimeType,
    sizeBytes: asset.sizeBytes,
    url: `/api/v1/assets/${asset.id}`,
    createdAt: asset.createdAt.toISOString(),
  };
}

function validateImageSignature(file: {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}): { extension: "png" | "jpg" | "webp"; mimeType: string; safeName: string } {
  if (!file || !file.buffer || file.size === 0) {
    throw new AppError(400, "EMPTY_FILE", "Uploaded image is empty.");
  }

  if (file.size > MAX_ASSET_SIZE_BYTES) {
    throw new AppError(
      400,
      "FILE_TOO_LARGE",
      "Image file must be 2 MB or smaller."
    );
  }

  const ext = path.extname(file.originalname).toLowerCase();
  const safeName =
    path
      .basename(file.originalname || "image")
      .replace(/[^\w.\- ]+/g, "_")
      .slice(0, 200) || "image";

  if (ext === ".svg" || file.mimetype === "image/svg+xml") {
    throw new AppError(
      400,
      "UNSUPPORTED_IMAGE_TYPE",
      "SVG images are not allowed. Use PNG, JPEG, or WebP."
    );
  }

  if (ext === ".png") {
    if (
      file.mimetype !== "image/png" ||
      file.buffer.length < PNG_MAGIC.length ||
      !file.buffer.subarray(0, PNG_MAGIC.length).equals(PNG_MAGIC)
    ) {
      throw new AppError(
        400,
        "INVALID_IMAGE_SIGNATURE",
        "File does not match a valid PNG image."
      );
    }
    return { extension: "png", mimeType: "image/png", safeName };
  }

  if (ext === ".jpg" || ext === ".jpeg") {
    if (
      file.mimetype !== "image/jpeg" ||
      file.buffer.length < JPEG_MAGIC.length ||
      !file.buffer.subarray(0, JPEG_MAGIC.length).equals(JPEG_MAGIC)
    ) {
      throw new AppError(
        400,
        "INVALID_IMAGE_SIGNATURE",
        "File does not match a valid JPEG image."
      );
    }
    return { extension: "jpg", mimeType: "image/jpeg", safeName };
  }

  if (ext === ".webp") {
    if (
      file.mimetype !== "image/webp" ||
      file.buffer.length < 12 ||
      !file.buffer.subarray(0, 4).equals(RIFF_MAGIC) ||
      !file.buffer.subarray(8, 12).equals(WEBP_MAGIC)
    ) {
      throw new AppError(
        400,
        "INVALID_IMAGE_SIGNATURE",
        "File does not match a valid WebP image."
      );
    }
    return { extension: "webp", mimeType: "image/webp", safeName };
  }

  throw new AppError(
    400,
    "UNSUPPORTED_IMAGE_TYPE",
    "Only PNG, JPEG, and WebP images are supported."
  );
}

export async function uploadUserAsset(
  userId: string,
  file: {
    originalname: string;
    mimetype: string;
    size: number;
    buffer: Buffer;
  },
  purpose: AssetPurpose,
  portfolioId?: string
): Promise<AssetSummary> {
  if (portfolioId) {
    const portfolio = await prisma.portfolio.findFirst({
      where: { id: portfolioId, userId },
      select: { id: true },
    });
    if (!portfolio) {
      throw new AppError(404, "PORTFOLIO_NOT_FOUND", "Portfolio not found.");
    }
  }

  const validated = validateImageSignature(file);
  const storageKey = `users/${userId}/assets/${randomUUID()}.${validated.extension}`;
  await storage.putObject(storageKey, file.buffer);

  const created = await prisma.asset.create({
    data: {
      userId,
      portfolioId: portfolioId ?? null,
      purpose: purpose as PrismaAssetPurpose,
      storageKey,
      originalName: validated.safeName,
      mimeType: validated.mimeType,
      sizeBytes: file.size,
    },
  });

  return toAssetSummary(created);
}

export async function getUserAssetContent(
  userId: string,
  assetId: string
): Promise<{ asset: Asset; buffer: Buffer }> {
  const asset = await prisma.asset.findFirst({
    where: { id: assetId, userId },
  });

  if (!asset) {
    throw new AppError(404, "ASSET_NOT_FOUND", "Asset not found.");
  }

  const buffer = await storage.getObject(asset.storageKey);
  return { asset, buffer };
}

function isAssetReferencedInPortfolios(
  assetId: string,
  portfolios: Array<{ theme: unknown }>
): boolean {
  for (const portfolio of portfolios) {
    if (!portfolio.theme || typeof portfolio.theme !== "object") continue;
    const theme = portfolio.theme as Record<string, unknown>;
    const bg = theme.background;
    if (
      bg &&
      typeof bg === "object" &&
      (bg as Record<string, unknown>).imageAssetId === assetId
    ) {
      return true;
    }
  }
  return false;
}

function isAssetReferencedInSections(
  assetId: string,
  sections: Array<{ content: unknown; settings: unknown }>
): boolean {
  for (const section of sections) {
    if (section.settings && typeof section.settings === "object") {
      const settingsObj = section.settings as Record<string, unknown>;
      if (
        settingsObj.backgroundImageAssetId === assetId ||
        settingsObj.imageAssetId === assetId
      ) {
        return true;
      }
    }
    if (!section.content || typeof section.content !== "object") continue;
    const obj = section.content as Record<string, unknown>;
    if (obj.avatarAssetId === assetId) {
      return true;
    }
    if (Array.isArray(obj.items)) {
      for (const item of obj.items) {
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

export async function deleteUserAsset(
  userId: string,
  assetId: string
): Promise<void> {
  const asset = await prisma.asset.findFirst({
    where: { id: assetId, userId },
  });

  if (!asset) {
    throw new AppError(404, "ASSET_NOT_FOUND", "Asset not found.");
  }

  const [userPortfolios, userSections] = await Promise.all([
    prisma.portfolio.findMany({
      where: { userId },
      select: { theme: true },
    }),
    prisma.portfolioSection.findMany({
      where: {
        portfolio: { userId },
      },
      select: { content: true, settings: true },
    }),
  ]);

  if (
    isAssetReferencedInPortfolios(assetId, userPortfolios) ||
    isAssetReferencedInSections(assetId, userSections)
  ) {
    throw new AppError(
      409,
      "ASSET_IN_USE",
      "Remove this image from your portfolio before deleting it."
    );
  }

  await prisma.asset.delete({ where: { id: asset.id } });
  await storage.deleteObject(asset.storageKey).catch(() => {});
}
