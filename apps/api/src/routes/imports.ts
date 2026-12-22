import {
  ApplyGitHubImportRequestSchema,
  ApplyImportRequestSchema,
  ApplyImportResponseSchema,
  GitHubImportJobResponseSchema,
  GitHubImportRequestSchema,
  ImportJobResponseSchema,
  ManualPortfolioProfileRequestSchema,
  MessageResponseSchema,
} from "@magicportfolio/contracts";
import { Router, type NextFunction, type Request, type Response } from "express";
import multer, { MulterError } from "multer";
import { z } from "zod";
import { requireAuth, requireVerifiedEmail } from "../middleware/auth.js";
import { validateBody } from "../middleware/validate.js";
import {
  MAX_RESUME_SIZE_BYTES,
  validateResumeUpload,
} from "../services/fileValidation.js";
import {
  applyGitHubImportJob,
  createGitHubImportJob,
} from "../services/githubImport.js";
import {
  applyImportJobToPortfolio,
  applyManualPortfolioProfile,
  createResumeImportJob,
  discardImportJob,
  getUserImportJob,
} from "../services/imports.js";
import { AppError } from "../utils/errors.js";

const UuidSchema = z.string().uuid();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_RESUME_SIZE_BYTES,
    files: 1,
  },
});

function handleSingleResumeUpload(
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
            "Resume file must be 5 MB or smaller."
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

function parseUuidParam(raw: string | string[] | undefined, label: string): string {
  const value = Array.isArray(raw) ? raw[0] : raw;
  const parsed = UuidSchema.safeParse(value);
  if (!parsed.success) {
    throw new AppError(400, "VALIDATION_ERROR", `Invalid ${label}.`);
  }
  return parsed.data;
}

export function createImportsRouter(): Router {
  const router = Router();

  router.use(requireAuth, requireVerifiedEmail);

  router.post("/resume", handleSingleResumeUpload, async (req, res) => {
    if (!req.file) {
      throw new AppError(400, "FILE_REQUIRED", "Please attach a PDF or DOCX resume file.");
    }

    let portfolioId: string | undefined;
    const rawPortfolioId = req.body?.portfolioId;
    if (typeof rawPortfolioId === "string" && rawPortfolioId.trim().length > 0) {
      const parsedId = UuidSchema.safeParse(rawPortfolioId.trim());
      if (!parsedId.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid portfolio ID.");
      }
      portfolioId = parsedId.data;
    }

    const validatedFile = validateResumeUpload(req.file);
    const importJob = await createResumeImportJob(
      req.auth!.user.id,
      validatedFile,
      portfolioId
    );
    res.status(201).json(ImportJobResponseSchema.parse({ importJob }));
  });

  router.get("/:importId", async (req, res) => {
    const importId = parseUuidParam(req.params.importId, "import ID");
    const importJob = await getUserImportJob(req.auth!.user.id, importId);
    res.status(200).json(ImportJobResponseSchema.parse({ importJob }));
  });

  router.post(
    "/:importId/apply",
    validateBody(ApplyImportRequestSchema),
    async (req, res) => {
      const importId = parseUuidParam(req.params.importId, "import ID");
      const result = await applyImportJobToPortfolio(
        req.auth!.user.id,
        importId,
        req.body
      );
      res.status(200).json(ApplyImportResponseSchema.parse(result));
    }
  );

  router.post("/:importId/discard", async (req, res) => {
    const importId = parseUuidParam(req.params.importId, "import ID");
    await discardImportJob(req.auth!.user.id, importId);
    res.status(200).json(
      MessageResponseSchema.parse({
        message: "Import job discarded and uploaded file removed.",
      })
    );
  });

  router.post(
    "/manual",
    validateBody(ManualPortfolioProfileRequestSchema),
    async (req, res) => {
      const result = await applyManualPortfolioProfile(
        req.auth!.user.id,
        req.body
      );
      res.status(200).json(ApplyImportResponseSchema.parse(result));
    }
  );

  router.post(
    "/github",
    validateBody(GitHubImportRequestSchema),
    async (req, res) => {
      const result = await createGitHubImportJob(req.auth!.user.id, req.body);
      res.status(201).json(GitHubImportJobResponseSchema.parse(result));
    }
  );

  router.post(
    "/github/:importId/apply",
    validateBody(ApplyGitHubImportRequestSchema),
    async (req, res) => {
      const importId = parseUuidParam(req.params.importId, "import ID");
      const result = await applyGitHubImportJob(
        req.auth!.user.id,
        importId,
        req.body
      );
      res.status(200).json(ApplyImportResponseSchema.parse(result));
    }
  );

  return router;
}
