import rateLimit from "express-rate-limit";
import { env } from "../config/env.js";

function shouldSkipRateLimit(): boolean {
  return (
    env.nodeEnv === "test" &&
    process.env.ENABLE_RATE_LIMIT_IN_TEST !== "true"
  );
}

export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 10,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skip: shouldSkipRateLimit,
  handler: (_req, res) => {
    res.status(429).json({
      error: {
        code: "RATE_LIMITED",
        message: "Too many authentication attempts. Please try again later.",
      },
    });
  },
});

export const aiRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 20,
  keyGenerator: (req) => req.auth?.user.id ?? req.ip ?? "anon",
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skip: shouldSkipRateLimit,
  handler: (_req, res) => {
    res.status(429).json({
      error: {
        code: "RATE_LIMITED",
        message: "Too many AI requests. Please try again later.",
      },
    });
  },
});
