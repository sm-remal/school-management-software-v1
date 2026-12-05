import { createHash, randomUUID } from "node:crypto";
import type { CorsOptions } from "cors";
import type { Request, RequestHandler } from "express";
import { ipKeyGenerator, rateLimit } from "express-rate-limit";
import config from "../config";
import { AppError } from "../utility/AppError";
import { responseMessages } from "../utility/responseMessages";

type GlobalRateLimiterOptions = Readonly<{
  windowMs?: number;
  limit?: number;
  skipHealthChecks?: boolean;
}>;

const requestIdMiddleware: RequestHandler = (_request, response, next) => {
  const requestId = randomUUID();
  response.locals.requestId = requestId;
  response.setHeader("X-Request-Id", requestId);
  next();
};

const createCorsOptions = (allowedOrigins: readonly string[]): CorsOptions => {
  const allowlist = new Set(allowedOrigins);

  return {
    credentials: true,
    optionsSuccessStatus: 204,
    origin: (origin, callback) => {
      // Requests without Origin are non-browser clients, same-origin requests,
      // health probes, or server-to-server calls. They still pass auth/RBAC.
      if (origin === undefined || allowlist.has(origin)) {
        callback(null, true);
        return;
      }

      callback(
        new AppError(403, responseMessages.corsOriginDenied, {
          code: "CORS_ORIGIN_DENIED",
        }),
      );
    },
  };
};

const isHealthRequest = (path: string): boolean =>
  path === "/health" || path.startsWith("/health/");

// Signed-in requests are counted per session token, so an office of staff
// behind one IP does not share one bucket; anonymous requests per IP. A forged
// token gets its own bucket but is rejected cheaply by JWT verification.
const clientKey = (request: Request): string => {
  const header = request.headers.authorization;
  if (typeof header === "string" && header.startsWith("Bearer ") && header.length > 20) {
    return `t:${createHash("sha256").update(header.slice(7)).digest("hex").slice(0, 32)}`;
  }
  return `ip:${ipKeyGenerator(request.ip ?? "")}`;
};

const createGlobalRateLimiter = (options: GlobalRateLimiterOptions = {}): RequestHandler =>
  rateLimit({
    windowMs: options.windowMs ?? config.rate_limit_window_ms,
    limit: options.limit ?? config.rate_limit_max_requests,
    keyGenerator: clientKey,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    skip: (request) => (options.skipHealthChecks ?? true) && isHealthRequest(request.path),
    handler: (_request, _response, next) => {
      next(
        new AppError(429, responseMessages.tooManyRequests, {
          code: "RATE_LIMIT_EXCEEDED",
        }),
      );
    },
  });

const authLimited = (code: string): RequestHandler =>
  ((_request, _response, next) => {
    next(new AppError(429, responseMessages.tooManyRequests, { code }));
  }) as RequestHandler;

// Password change: a few attempts per client.
const createAuthRateLimiter = (): RequestHandler =>
  rateLimit({
    windowMs: config.rate_limit_window_ms,
    limit: Math.min(config.rate_limit_max_requests, 20),
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: authLimited("AUTH_RATE_LIMITED"),
  });

// The login identity (email or phone) from the parsed body, normalised.
const loginIdentity = (request: Request): string => {
  const identity = (request.body as { identity?: unknown } | undefined)?.identity;
  return typeof identity === "string" ? identity.trim().toLowerCase().slice(0, 254) : "";
};

// Login (security review 2026-11-24). Failed attempts are counted per client
// AND account, so guessing from one address blocks only that address for that
// account, and staff sharing an office IP do not lock each other out. A wider
// per-client cap limits trying many accounts from one address.
const createLoginRateLimiters = (): RequestHandler[] => [
  rateLimit({
    windowMs: config.rate_limit_window_ms,
    limit: 50,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: authLimited("AUTH_RATE_LIMITED"),
  }),
  rateLimit({
    windowMs: config.rate_limit_window_ms,
    limit: config.auth_max_failed_attempts,
    skipSuccessfulRequests: true,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    keyGenerator: (request) => `${ipKeyGenerator(request.ip ?? "")}|${loginIdentity(request)}`,
    handler: authLimited("AUTH_RATE_LIMITED"),
  }),
];

// Refresh and logout run every ~15 minutes per open tab, so they get a
// higher limit than login; a 429 here must not log anyone out.
const createSessionRateLimiter = (): RequestHandler =>
  rateLimit({
    windowMs: config.rate_limit_window_ms,
    limit: 300,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: authLimited("AUTH_RATE_LIMITED"),
  });

// Uploads are expensive (image decoding and disk writes), so they get a tighter
// per-client limit than ordinary API calls.
const createUploadRateLimiter = (): RequestHandler =>
  rateLimit({
    windowMs: config.rate_limit_window_ms,
    limit: Math.min(config.rate_limit_max_requests, 30),
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: (_request, _response, next) => {
      next(
        new AppError(429, responseMessages.tooManyRequests, {
          code: "UPLOAD_RATE_LIMITED",
        }),
      );
    },
  });

// The public document check (docs/VERIFICATION.md) needs no sign-in, so each
// client gets only a few lookups a minute to stop guessing codes.
const createVerifyRateLimiter = (): RequestHandler =>
  rateLimit({
    windowMs: 60_000,
    limit: 10,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: (_request, _response, next) => {
      next(
        new AppError(429, responseMessages.tooManyRequests, {
          code: "VERIFY_RATE_LIMITED",
        }),
      );
    },
  });

export type { GlobalRateLimiterOptions };
export {
  clientKey,
  createAuthRateLimiter,
  createCorsOptions,
  createGlobalRateLimiter,
  createLoginRateLimiters,
  createSessionRateLimiter,
  createUploadRateLimiter,
  createVerifyRateLimiter,
  loginIdentity,
  requestIdMiddleware,
};
