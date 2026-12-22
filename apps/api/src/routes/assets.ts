import {
  AssetPurposeSchema,
  AssetResponseSchema,
  MessageResponseSchema,
} from "@magicportfolio/contracts";
import { Router, type NextFunction, type Request, type Response } from "express";
import multer, { MulterError } from "multer";
import { z } from "zod";
import { requireAuth, requireVerifiedEmail } from "../middleware/auth.js";
import {
  deleteUserAsset,
  getUserAssetContent,
  MAX_ASSET_SIZE_BYTES,
  uploadUserAsset,
} from "../services/assets.js";
import { AppError } from "../utils/errors.js";

const UuidSchema = z.string().uuid();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_ASSET_SIZE_BYTES,
    files: 1,
  },
});

function handleSingleImageUpload(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  upload.single("file")(req, res, (err: unknown) => {
    if (err instanceof MulterError) {
      if (err.code === "LIMIT_FILE_SIZE") {
        next(
          new AppError(
            400,
            "FILE_TOO_LARGE",
            "Image file must be 2 MB or smaller."
          )
        );
        return;
      }
      next(new AppError(400, "UPLOAD_ERROR", err.message));
      return;
    }
    if (err) {
      next(err);
      return;
    }
    next();
  });
}

function parseAssetId(raw: string | string[] | undefined): string {
  const value = Array.isArray(raw) ? raw[0] : raw;
  const parsed = UuidSchema.safeParse(value);
  if (!parsed.success) {
    throw new AppError(400, "VALIDATION_ERROR", "Invalid asset ID.");
  }
  return parsed.data;
}

export function createAssetsRouter(): Router {
  const router = Router();

  router.use(requireAuth, requireVerifiedEmail);

  router.post("/", handleSingleImageUpload, async (req, res) => {
    if (!req.file) {
      throw new AppError(400, "FILE_REQUIRED", "Please attach an image file.");
    }

    const purposeParsed = AssetPurposeSchema.safeParse(
      req.body?.purpose ?? "PORTFOLIO"
    );
    const purpose = purposeParsed.success ? purposeParsed.data : "PORTFOLIO";

    let portfolioId: string | undefined;
    if (
      typeof req.body?.portfolioId === "string" &&
      req.body.portfolioId.trim().length > 0
    ) {
      const idParsed = UuidSchema.safeParse(req.body.portfolioId.trim());
      if (!idParsed.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid portfolio ID.");
      }
      portfolioId = idParsed.data;
    }

    const asset = await uploadUserAsset(
      req.auth!.user.id,
      req.file,
      purpose,
      portfolioId
    );
    res.status(201).json(AssetResponseSchema.parse({ asset }));
  });

  router.get("/:assetId", async (req, res) => {
    const assetId = parseAssetId(req.params.assetId);
    const { asset, buffer } = await getUserAssetContent(
      req.auth!.user.id,
      assetId
    );

    res.setHeader("Content-Type", asset.mimeType);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "private, max-age=3600");
    res.status(200).send(buffer);
  });

  router.delete("/:assetId", async (req, res) => {
    const assetId = parseAssetId(req.params.assetId);
    await deleteUserAsset(req.auth!.user.id, assetId);
    res.status(200).json(
      MessageResponseSchema.parse({
        message: "Asset deleted successfully.",
      })
    );
  });

  return router;
}
