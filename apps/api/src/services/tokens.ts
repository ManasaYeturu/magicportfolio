import { createHash, randomBytes } from "node:crypto";

/**
 * Generate a cryptographically secure random opaque token (256 bits).
 */
export function generateOpaqueToken(): string {
  return randomBytes(32).toString("base64url");
}

/**
 * Hash an opaque token using SHA-256 before storing in PostgreSQL.
 */
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
