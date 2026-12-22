import {
  AuthResponseSchema,
  ForgotPasswordRequestSchema,
  LoginRequestSchema,
  MessageResponseSchema,
  RegisterRequestSchema,
  ResetPasswordRequestSchema,
  SessionsListResponseSchema,
  VerifyEmailRequestSchema,
} from "@magicportfolio/contracts";
import { Router, type Request } from "express";
import { z } from "zod";
import {
  clearSessionCookie,
  getSessionCookieOptions,
  requireAuth,
  SESSION_COOKIE_NAME,
} from "../middleware/auth.js";
import { authRateLimiter } from "../middleware/rateLimit.js";
import { validateBody } from "../middleware/validate.js";
import {
  listActiveSessions,
  loginUser,
  logoutSession,
  registerUser,
  requestPasswordReset,
  resendVerificationEmail,
  resetPasswordWithToken,
  revokeOtherUserSessions,
  revokeUserSession,
  toAuthUser,
  verifyEmailToken,
} from "../services/auth.js";
import { AppError } from "../utils/errors.js";

const UuidParamSchema = z.string().uuid();

function getSessionMeta(req: Request) {
  return {
    userAgent: req.get("user-agent") ?? null,
    ipAddress: req.ip ?? null,
  };
}

export function createAuthRouter(): Router {
  const router = Router();

  router.post(
    "/register",
    authRateLimiter,
    validateBody(RegisterRequestSchema),
    async (req, res) => {
      const { user, sessionToken } = await registerUser(
        req.body,
        getSessionMeta(req)
      );
      res.cookie(SESSION_COOKIE_NAME, sessionToken, getSessionCookieOptions());
      res.status(201).json(AuthResponseSchema.parse({ user }));
    }
  );

  router.post(
    "/login",
    authRateLimiter,
    validateBody(LoginRequestSchema),
    async (req, res) => {
      const { user, sessionToken } = await loginUser(
        req.body,
        getSessionMeta(req)
      );
      res.cookie(SESSION_COOKIE_NAME, sessionToken, getSessionCookieOptions());
      res.status(200).json(AuthResponseSchema.parse({ user }));
    }
  );

  router.post("/logout", requireAuth, async (req, res) => {
    await logoutSession(req.auth!.sessionId);
    clearSessionCookie(res);
    res
      .status(200)
      .json(MessageResponseSchema.parse({ message: "Logged out successfully." }));
  });

  router.get("/me", requireAuth, (req, res) => {
    const user = toAuthUser(req.auth!.user);
    res.status(200).json(AuthResponseSchema.parse({ user }));
  });

  router.post(
    "/verify-email",
    validateBody(VerifyEmailRequestSchema),
    async (req, res) => {
      const user = await verifyEmailToken(req.body);
      res.status(200).json(AuthResponseSchema.parse({ user }));
    }
  );

  router.post(
    "/resend-verification",
    authRateLimiter,
    requireAuth,
    async (req, res) => {
      await resendVerificationEmail(req.auth!.user.id);
      res.status(200).json(
        MessageResponseSchema.parse({
          message: "Verification email has been sent.",
        })
      );
    }
  );

  router.post(
    "/forgot-password",
    authRateLimiter,
    validateBody(ForgotPasswordRequestSchema),
    async (req, res) => {
      await requestPasswordReset(req.body);
      res.status(200).json(
        MessageResponseSchema.parse({
          message:
            "If an account with that email exists, a password reset link has been sent.",
        })
      );
    }
  );

  router.post(
    "/reset-password",
    authRateLimiter,
    validateBody(ResetPasswordRequestSchema),
    async (req, res) => {
      await resetPasswordWithToken(req.body);
      clearSessionCookie(res);
      res.status(200).json(
        MessageResponseSchema.parse({
          message: "Password has been reset successfully. Please log in again.",
        })
      );
    }
  );

  router.get("/sessions", requireAuth, async (req, res) => {
    const sessions = await listActiveSessions(
      req.auth!.user.id,
      req.auth!.sessionId
    );
    res.status(200).json(SessionsListResponseSchema.parse({ sessions }));
  });

  router.delete("/sessions/:sessionId", requireAuth, async (req, res) => {
    const rawId = Array.isArray(req.params.sessionId)
      ? req.params.sessionId[0]
      : req.params.sessionId;
    const parsedId = UuidParamSchema.safeParse(rawId);
    if (!parsedId.success) {
      throw new AppError(400, "VALIDATION_ERROR", "Invalid session ID.");
    }

    await revokeUserSession(req.auth!.user.id, parsedId.data);
    if (parsedId.data === req.auth!.sessionId) {
      clearSessionCookie(res);
    }

    res.status(200).json(
      MessageResponseSchema.parse({
        message: "Session revoked successfully.",
      })
    );
  });

  router.delete("/sessions", requireAuth, async (req, res) => {
    await revokeOtherUserSessions(req.auth!.user.id, req.auth!.sessionId);
    res.status(200).json(
      MessageResponseSchema.parse({
        message: "All other sessions have been revoked.",
      })
    );
  });

  return router;
}
