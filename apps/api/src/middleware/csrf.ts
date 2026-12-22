import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { env, isAllowedWebOrigin } from "../config/env.js";

const cookieName = "mp_csrf";
const safeMethods = new Set(["GET", "HEAD", "OPTIONS"]);

function sign(nonce: string): string {
  return createHmac("sha256", env.csrfSecret).update(nonce).digest("base64url");
}

function issueToken(): string {
  const nonce = randomBytes(32).toString("base64url");
  return `${nonce}.${sign(nonce)}`;
}

function constantTimeEqual(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  return (
    leftBuffer.length === rightBuffer.length &&
    timingSafeEqual(leftBuffer, rightBuffer)
  );
}

function isValidToken(token: string): boolean {
  const parts = token.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return false;
  return constantTimeEqual(parts[1], sign(parts[0]));
}

export function issueCsrfToken(_req: Request, res: Response): void {
  const token = issueToken();
  res.cookie(cookieName, token, {
    httpOnly: true,
    secure: env.isProduction,
    sameSite: "strict",
    path: "/api/v1",
    maxAge: 60 * 60 * 1000,
  });
  res.setHeader("Cache-Control", "no-store");
  res.json({ csrfToken: token });
}

export function csrfProtection(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  if (safeMethods.has(req.method)) {
    next();
    return;
  }

  if (!isAllowedWebOrigin(req.get("origin"))) {
    res.status(403).json({
      error: { code: "CSRF_ORIGIN_REJECTED", message: "Request origin rejected." },
    });
    return;
  }

  const cookieToken = req.cookies?.[cookieName];
  const headerToken = req.get("x-csrf-token");
  if (
    typeof cookieToken !== "string" ||
    typeof headerToken !== "string" ||
    !constantTimeEqual(cookieToken, headerToken) ||
    !isValidToken(headerToken)
  ) {
    res.status(403).json({
      error: { code: "CSRF_TOKEN_INVALID", message: "CSRF validation failed." },
    });
    return;
  }

  next();
}
