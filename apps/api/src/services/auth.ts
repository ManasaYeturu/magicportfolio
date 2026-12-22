import type {
  AuthUser,
  ForgotPasswordRequest,
  LoginRequest,
  RegisterRequest,
  ResetPasswordRequest,
  SessionSummary,
  VerifyEmailRequest,
} from "@magicportfolio/contracts";
import { AuthTokenPurpose, type User } from "@prisma/client";
import { env } from "../config/env.js";
import { prisma } from "../db/prisma.js";
import { AppError } from "../utils/errors.js";
import { mailer } from "./mailer.js";
import { hashPassword, verifyPassword } from "./password.js";
import { generateOpaqueToken, hashToken } from "./tokens.js";

const EMAIL_VERIFICATION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const PASSWORD_RESET_TTL_MS = 60 * 60 * 1000; // 1 hour

export interface SessionMetadata {
  userAgent?: string | null;
  ipAddress?: string | null;
}

export function toAuthUser(user: Pick<
  User,
  "id" | "email" | "fullName" | "emailVerifiedAt" | "createdAt"
>): AuthUser {
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName ?? null,
    emailVerified: user.emailVerifiedAt !== null,
    createdAt: user.createdAt.toISOString(),
  };
}

function getSessionExpiry(): Date {
  return new Date(Date.now() + env.sessionTtlDays * 24 * 60 * 60 * 1000);
}

async function createSessionForUser(
  userId: string,
  meta: SessionMetadata
): Promise<string> {
  const rawToken = generateOpaqueToken();
  const tokenHash = hashToken(rawToken);
  const now = new Date();

  await prisma.session.create({
    data: {
      userId,
      tokenHash,
      userAgent: meta.userAgent ? meta.userAgent.slice(0, 255) : null,
      ipAddress: meta.ipAddress ? meta.ipAddress.slice(0, 64) : null,
      lastUsedAt: now,
      expiresAt: getSessionExpiry(),
    },
  });

  return rawToken;
}

async function issueAuthToken(
  userId: string,
  purpose: AuthTokenPurpose,
  ttlMs: number
): Promise<string> {
  const rawToken = generateOpaqueToken();
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + ttlMs);
  const now = new Date();

  await prisma.$transaction(async (tx) => {
    await tx.authToken.updateMany({
      where: {
        userId,
        purpose,
        consumedAt: null,
      },
      data: {
        consumedAt: now,
      },
    });

    await tx.authToken.create({
      data: {
        userId,
        tokenHash,
        purpose,
        expiresAt,
      },
    });
  });

  return rawToken;
}

export async function registerUser(
  input: RegisterRequest,
  meta: SessionMetadata
): Promise<{ user: AuthUser; sessionToken: string }> {
  const existing = await prisma.user.findUnique({
    where: { email: input.email },
    select: { id: true },
  });

  if (existing) {
    throw new AppError(
      409,
      "EMAIL_ALREADY_IN_USE",
      "An account with this email address already exists."
    );
  }

  const passwordHash = await hashPassword(input.password);

  const user = await prisma.user.create({
    data: {
      email: input.email,
      fullName: input.fullName ?? null,
      passwordHash,
    },
  });

  const verificationToken = await issueAuthToken(
    user.id,
    AuthTokenPurpose.EMAIL_VERIFICATION,
    EMAIL_VERIFICATION_TTL_MS
  );
  await mailer.sendVerificationEmail(user.email, verificationToken);

  const sessionToken = await createSessionForUser(user.id, meta);

  return {
    user: toAuthUser(user),
    sessionToken,
  };
}

export async function loginUser(
  input: LoginRequest,
  meta: SessionMetadata
): Promise<{ user: AuthUser; sessionToken: string }> {
  const user = await prisma.user.findUnique({
    where: { email: input.email },
  });

  if (!user) {
    throw new AppError(
      401,
      "INVALID_CREDENTIALS",
      "Invalid email or password."
    );
  }

  const valid = await verifyPassword(user.passwordHash, input.password);
  if (!valid) {
    throw new AppError(
      401,
      "INVALID_CREDENTIALS",
      "Invalid email or password."
    );
  }

  const sessionToken = await createSessionForUser(user.id, meta);

  return {
    user: toAuthUser(user),
    sessionToken,
  };
}

export async function logoutSession(sessionId: string): Promise<void> {
  await prisma.session.updateMany({
    where: {
      id: sessionId,
      revokedAt: null,
    },
    data: {
      revokedAt: new Date(),
    },
  });
}

export async function verifyEmailToken(
  input: VerifyEmailRequest
): Promise<AuthUser> {
  const tokenHash = hashToken(input.token);
  const now = new Date();

  const authToken = await prisma.authToken.findUnique({
    where: { tokenHash },
    include: { user: true },
  });

  if (
    !authToken ||
    authToken.purpose !== AuthTokenPurpose.EMAIL_VERIFICATION ||
    authToken.consumedAt !== null ||
    authToken.expiresAt <= now
  ) {
    throw new AppError(
      400,
      "INVALID_OR_EXPIRED_TOKEN",
      "Verification link is invalid or has expired."
    );
  }

  const updatedUser = await prisma.$transaction(async (tx) => {
    const claimed = await tx.authToken.updateMany({
      where: {
        id: authToken.id,
        consumedAt: null,
      },
      data: {
        consumedAt: now,
      },
    });

    if (claimed.count === 0) {
      throw new AppError(
        400,
        "INVALID_OR_EXPIRED_TOKEN",
        "Verification link is invalid or has expired."
      );
    }

    return tx.user.update({
      where: { id: authToken.userId },
      data: {
        emailVerifiedAt: authToken.user.emailVerifiedAt ?? now,
      },
    });
  });

  return toAuthUser(updatedUser);
}

export async function resendVerificationEmail(userId: string): Promise<void> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
  });

  if (!user) {
    throw new AppError(404, "USER_NOT_FOUND", "User not found.");
  }

  if (user.emailVerifiedAt !== null) {
    throw new AppError(
      400,
      "EMAIL_ALREADY_VERIFIED",
      "Your email address is already verified."
    );
  }

  const verificationToken = await issueAuthToken(
    user.id,
    AuthTokenPurpose.EMAIL_VERIFICATION,
    EMAIL_VERIFICATION_TTL_MS
  );
  await mailer.sendVerificationEmail(user.email, verificationToken);
}

export async function requestPasswordReset(
  input: ForgotPasswordRequest
): Promise<void> {
  const user = await prisma.user.findUnique({
    where: { email: input.email },
  });

  if (!user) {
    return;
  }

  const resetToken = await issueAuthToken(
    user.id,
    AuthTokenPurpose.PASSWORD_RESET,
    PASSWORD_RESET_TTL_MS
  );
  await mailer.sendPasswordResetEmail(user.email, resetToken);
}

export async function resetPasswordWithToken(
  input: ResetPasswordRequest
): Promise<void> {
  const tokenHash = hashToken(input.token);
  const now = new Date();

  const authToken = await prisma.authToken.findUnique({
    where: { tokenHash },
  });

  if (
    !authToken ||
    authToken.purpose !== AuthTokenPurpose.PASSWORD_RESET ||
    authToken.consumedAt !== null ||
    authToken.expiresAt <= now
  ) {
    throw new AppError(
      400,
      "INVALID_OR_EXPIRED_TOKEN",
      "Password reset link is invalid or has expired."
    );
  }

  const newPasswordHash = await hashPassword(input.password);

  await prisma.$transaction(async (tx) => {
    const claimed = await tx.authToken.updateMany({
      where: {
        id: authToken.id,
        consumedAt: null,
      },
      data: {
        consumedAt: now,
      },
    });

    if (claimed.count === 0) {
      throw new AppError(
        400,
        "INVALID_OR_EXPIRED_TOKEN",
        "Password reset link is invalid or has expired."
      );
    }

    await tx.user.update({
      where: { id: authToken.userId },
      data: { passwordHash: newPasswordHash },
    });

    await tx.session.updateMany({
      where: {
        userId: authToken.userId,
        revokedAt: null,
      },
      data: {
        revokedAt: now,
      },
    });
  });
}

export async function listActiveSessions(
  userId: string,
  currentSessionId: string
): Promise<SessionSummary[]> {
  const now = new Date();
  const sessions = await prisma.session.findMany({
    where: {
      userId,
      revokedAt: null,
      expiresAt: { gt: now },
    },
    orderBy: { createdAt: "desc" },
  });

  return sessions.map((session) => ({
    id: session.id,
    userAgent: session.userAgent ?? null,
    ipAddress: session.ipAddress ?? null,
    lastUsedAt: session.lastUsedAt ? session.lastUsedAt.toISOString() : null,
    expiresAt: session.expiresAt.toISOString(),
    createdAt: session.createdAt.toISOString(),
    isCurrent: session.id === currentSessionId,
  }));
}

export async function revokeUserSession(
  userId: string,
  sessionId: string
): Promise<void> {
  const result = await prisma.session.updateMany({
    where: {
      id: sessionId,
      userId,
      revokedAt: null,
    },
    data: {
      revokedAt: new Date(),
    },
  });

  if (result.count === 0) {
    throw new AppError(
      404,
      "SESSION_NOT_FOUND",
      "Active session not found."
    );
  }
}

export async function revokeOtherUserSessions(
  userId: string,
  currentSessionId: string
): Promise<number> {
  const result = await prisma.session.updateMany({
    where: {
      userId,
      id: { not: currentSessionId },
      revokedAt: null,
    },
    data: {
      revokedAt: new Date(),
    },
  });

  return result.count;
}
