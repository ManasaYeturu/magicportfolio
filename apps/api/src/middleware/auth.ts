import type { CookieOptions, NextFunction, Request, Response } from "express";
import { env } from "../config/env.js";
import { prisma } from "../db/prisma.js";
import { hashToken } from "../services/tokens.js";
import { AppError } from "../utils/errors.js";

export const SESSION_COOKIE_NAME = "mp_session";
const LAST_USED_THROTTLE_MS = 5 * 60 * 1000;

export function getSessionCookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    secure: env.isProduction,
    sameSite: "lax",
    path: "/",
    maxAge: env.sessionTtlDays * 24 * 60 * 60 * 1000,
  };
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    secure: env.isProduction,
    sameSite: "lax",
    path: "/",
  });
}

export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const rawToken = req.cookies?.[SESSION_COOKIE_NAME];
  if (typeof rawToken !== "string" || rawToken.length === 0) {
    res.status(401).json({
      error: {
        code: "UNAUTHORIZED",
        message: "Authentication is required.",
      },
    });
    return;
  }

  const tokenHash = hashToken(rawToken);
  const now = new Date();

  const session = await prisma.session.findUnique({
    where: { tokenHash },
    include: {
      user: {
        select: {
          id: true,
          email: true,
          fullName: true,
          emailVerifiedAt: true,
          createdAt: true,
        },
      },
    },
  });

  if (
    !session ||
    session.revokedAt !== null ||
    session.expiresAt <= now
  ) {
    clearSessionCookie(res);
    res.status(401).json({
      error: {
        code: "UNAUTHORIZED",
        message: "Session is invalid or has expired.",
      },
    });
    return;
  }

  if (
    !session.lastUsedAt ||
    now.getTime() - session.lastUsedAt.getTime() > LAST_USED_THROTTLE_MS
  ) {
    void prisma.session
      .update({
        where: { id: session.id },
        data: { lastUsedAt: now },
      })
      .catch(() => {
        // Non-critical metadata update
      });
  }

  req.auth = {
    user: session.user,
    sessionId: session.id,
  };
  next();
}

export function requireVerifiedEmail(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  if (!req.auth) {
    res.status(401).json({
      error: {
        code: "UNAUTHORIZED",
        message: "Authentication is required.",
      },
    });
    return;
  }

  if (req.auth.user.emailVerifiedAt === null) {
    res.status(403).json({
      error: {
        code: "EMAIL_NOT_VERIFIED",
        message: "Please verify your email address before accessing this resource.",
      },
    });
    return;
  }

  next();
}

export function assertOwnership(ownerId: string, currentUserId: string): void {
  if (ownerId !== currentUserId) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "You do not have permission to access this resource."
    );
  }
}
