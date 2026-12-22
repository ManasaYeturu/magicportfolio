import { TemplateListResponseSchema } from "@magicportfolio/contracts";
import { Router } from "express";
import { requireAuth, requireVerifiedEmail } from "../middleware/auth.js";
import { listActiveTemplates } from "../services/templates.js";

export function createTemplatesRouter(): Router {
  const router = Router();

  router.use(requireAuth, requireVerifiedEmail);

  router.get("/", async (_req, res) => {
    const templates = await listActiveTemplates();
    res.status(200).json(TemplateListResponseSchema.parse({ templates }));
  });

  return router;
}
