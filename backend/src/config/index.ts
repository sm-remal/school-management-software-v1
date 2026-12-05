import dotenv from "dotenv";
import path from "node:path";
import { z, type ZodIssue } from "zod";

dotenv.config({ path: path.resolve(process.cwd(), ".env"), quiet: true });

const durationPattern = /^\d+(?:ms|s|m|h|d)$/;
const bodyLimitPattern = /^\d+(?:kb|mb)$/i;
const postgresUrlPattern = /^postgres(?:ql)?:\/\//i;

const corsOriginSchema = z
  .string()
  .trim()
  .url("CORS origin must be a valid absolute URL")
  .refine((value) => {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  }, "CORS origin must use http or https")
  .refine((value) => {
    const url = new URL(value);
    const withoutTrailingSlash = value.endsWith("/") ? value.slice(0, -1) : value;
    return url.origin === withoutTrailingSlash;
  }, "CORS origin must not include a path, query, credentials, or fragment")
  .transform((value) => new URL(value).origin);

const corsAllowedOriginsSchema = z
  .string()
  .transform((value) =>
    value
      .split(",")
      .map((origin) => origin.trim())
      .filter(Boolean),
  )
  .pipe(z.array(corsOriginSchema).min(1, "At least one CORS origin is required"));

const environmentSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    PORT: z.coerce.number().int().min(1).max(65_535).default(5_000),
    APP_URL: z.string().trim().url("APP_URL must be a valid absolute URL"),
    CORS_ALLOWED_ORIGINS: corsAllowedOriginsSchema,
    REQUEST_BODY_LIMIT: z
      .string()
      .trim()
      .regex(bodyLimitPattern, "REQUEST_BODY_LIMIT must look like 100kb or 1mb")
      .default("1mb"),
    RATE_LIMIT_WINDOW_MS: z.coerce
      .number()
      .int()
      .min(1_000)
      .default(15 * 60 * 1_000),
    RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().positive().default(200),
    // Failed logins allowed per account from one client (IP) per window.
    AUTH_MAX_FAILED_ATTEMPTS: z.coerce.number().int().min(1).max(20).default(5),
    // Failed logins on one account from all clients before the account itself
    // locks (a backstop against distributed guessing; security review 2026-11-24).
    AUTH_ACCOUNT_LOCK_ATTEMPTS: z.coerce.number().int().min(5).max(200).default(20),
    // Express "trust proxy": false (direct), a hop count such as 1 (one reverse
    // proxy, e.g. cPanel/Passenger), or a list of trusted proxy addresses.
    TRUST_PROXY: z
      .string()
      .trim()
      .default("false")
      .transform((value): boolean | number | string => {
        if (value === "false" || value === "") return false;
        if (value === "true") return true;
        if (/^\d+$/.test(value)) return Number(value);
        return value;
      }),
    AUTH_LOCKOUT_DURATION_MS: z.coerce.number().int().min(60_000).max(86_400_000).default(900_000),
    AUTH_ACCESS_TOKEN_EXPIRES_IN: z
      .string()
      .trim()
      .regex(durationPattern, "AUTH_ACCESS_TOKEN_EXPIRES_IN must look like 15m, 1h, or 1d")
      .default("15m"),
    AUTH_REFRESH_TOKEN_EXPIRES_IN: z
      .string()
      .trim()
      .regex(durationPattern, "AUTH_REFRESH_TOKEN_EXPIRES_IN must look like 1h, 7d, or 30d")
      .default("7d"),
    // How long an admin-issued temporary password can be used to sign in.
    AUTH_TEMPORARY_PASSWORD_TTL: z
      .string()
      .trim()
      .regex(durationPattern, "AUTH_TEMPORARY_PASSWORD_TTL must look like 72h or 3d")
      .default("72h"),
    // The longest one login can be kept alive by refreshing; then sign in again.
    AUTH_SESSION_MAX_LIFETIME: z
      .string()
      .trim()
      .regex(durationPattern, "AUTH_SESSION_MAX_LIFETIME must look like 7d or 30d")
      .default("30d"),
    LOG_LEVEL: z
      .enum(["trace", "debug", "info", "warn", "error", "fatal", "silent"])
      .default("info"),
    DATABASE_URL: z
      .string()
      .trim()
      .min(1, "DATABASE_URL is required")
      .regex(postgresUrlPattern, "DATABASE_URL must be a PostgreSQL URL"),
    BCRYPT_SALT_ROUNDS: z.coerce.number().int().min(10).max(15),
    JWT_ACCESS_SECRET: z.string().min(32, "JWT_ACCESS_SECRET must contain at least 32 characters"),
    JWT_REFRESH_SECRET: z
      .string()
      .min(32, "JWT_REFRESH_SECRET must contain at least 32 characters"),
    // Note: JWT_ACCESS_EXPIRES_IN, JWT_REFRESH_EXPIRES_IN and JWT_REFRESH_SECRET
    // are validated for compatibility but token lifetimes come from
    // AUTH_ACCESS_TOKEN_EXPIRES_IN / AUTH_REFRESH_TOKEN_EXPIRES_IN, and refresh
    // tokens are opaque (not JWTs). Change those, not these.
    JWT_ACCESS_EXPIRES_IN: z
      .string()
      .trim()
      .regex(durationPattern, "JWT_ACCESS_EXPIRES_IN must look like 15m, 1h, or 1d"),
    JWT_REFRESH_EXPIRES_IN: z
      .string()
      .trim()
      .regex(durationPattern, "JWT_REFRESH_EXPIRES_IN must look like 1h, 7d, or 30d"),
    // 32 random bytes, base64-encoded. Encrypts sensitive fields such as birth
    // registration numbers. Losing or changing it makes stored values unreadable.
    DATA_ENCRYPTION_KEY: z
      .string()
      .trim()
      .refine(
        (value) =>
          /^[A-Za-z0-9+/]+={0,2}$/.test(value) && Buffer.from(value, "base64").length === 32,
        "DATA_ENCRYPTION_KEY must be 32 random bytes encoded as base64",
      ),
    // Absolute path of the persistent upload storage, outside public_html and the
    // deployment output. Optional in development/test (defaults to ./storage).
    STORAGE_ROOT: z
      .string()
      .trim()
      .optional()
      .transform((value) => value || undefined)
      .refine((value) => value === undefined || path.isAbsolute(value), {
        message: "STORAGE_ROOT must be an absolute path",
      }),
    UPLOAD_IMAGE_MAX_BYTES: z.coerce.number().int().min(100_000).max(10_000_000).default(2_000_000),
    // Attachments (PDF, Word, PowerPoint, Excel, images) for syllabi and class notes.
    UPLOAD_DOCUMENT_MAX_BYTES: z.coerce
      .number()
      .int()
      .min(100_000)
      .max(25_000_000)
      .default(10_000_000),
    // SMS step 12a: "test" writes messages to the log without sending them;
    // "off" leaves them queued. Real providers are added later. Defaults to
    // "off" in production and "test" elsewhere.
    SMS_PROVIDER: z.enum(["off", "test"]).optional(),
  })
  .superRefine((value, context) => {
    if (value.NODE_ENV === "production" && !value.STORAGE_ROOT) {
      context.addIssue({
        code: "custom",
        path: ["STORAGE_ROOT"],
        message: "STORAGE_ROOT is required in production",
      });
    }
  });

type EnvironmentInput = NodeJS.ProcessEnv;

export type AppConfig = Readonly<{
  node_env: "development" | "test" | "production";
  port: number;
  app_url: string;
  cors_allowed_origins: readonly string[];
  request_body_limit: string;
  rate_limit_window_ms: number;
  rate_limit_max_requests: number;
  auth_max_failed_attempts: number;
  auth_account_lock_attempts: number;
  auth_lockout_duration_ms: number;
  trust_proxy: boolean | number | string;
  auth_access_token_expires_in: string;
  auth_refresh_token_expires_in: string;
  auth_session_max_lifetime: string;
  auth_temporary_password_ttl: string;
  log_level: "trace" | "debug" | "info" | "warn" | "error" | "fatal" | "silent";
  database_url: string;
  bcrypt_salt_rounds: number;
  jwt_access_secret: string;
  jwt_refresh_secret: string;
  jwt_access_expires_in: string;
  jwt_refresh_expires_in: string;
  data_encryption_key: Buffer;
  storage_root: string;
  upload_image_max_bytes: number;
  upload_document_max_bytes: number;
  sms_provider: "off" | "test";
}>;

export class ConfigValidationError extends Error {
  readonly issues: readonly string[];

  constructor(issues: readonly ZodIssue[]) {
    const safeIssues = issues.map((issue) => {
      const key = issue.path.join(".") || "environment";
      return `${key}: ${issue.message}`;
    });

    super(`Invalid environment configuration:\n- ${safeIssues.join("\n- ")}`);
    this.name = "ConfigValidationError";
    this.issues = Object.freeze(safeIssues);
  }
}

const nonEmpty = (value: string | undefined): string | undefined => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
};

export const loadConfig = (environment: EnvironmentInput = process.env): AppConfig => {
  const normalizedEnvironment = {
    ...environment,
    // Prefer the correctly spelled keys. The legacy aliases keep existing
    // deployments working while operators migrate their environment safely.
    JWT_ACCESS_SECRET:
      nonEmpty(environment.JWT_ACCESS_SECRET) ?? nonEmpty(environment.JWT_ACCESS_SECRETE),
    JWT_REFRESH_SECRET:
      nonEmpty(environment.JWT_REFRESH_SECRET) ?? nonEmpty(environment.JWT_REFRESH_SECRETE),
    CORS_ALLOWED_ORIGINS:
      nonEmpty(environment.CORS_ALLOWED_ORIGINS) ?? nonEmpty(environment.APP_URL),
  };

  const result = environmentSchema.safeParse(normalizedEnvironment);

  if (!result.success) {
    throw new ConfigValidationError(result.error.issues);
  }

  const environmentValues = result.data;
  const uniqueCorsOrigins = [...new Set(environmentValues.CORS_ALLOWED_ORIGINS)];

  return Object.freeze({
    node_env: environmentValues.NODE_ENV,
    port: environmentValues.PORT,
    app_url: environmentValues.APP_URL,
    cors_allowed_origins: Object.freeze(uniqueCorsOrigins),
    request_body_limit: environmentValues.REQUEST_BODY_LIMIT.toLowerCase(),
    rate_limit_window_ms: environmentValues.RATE_LIMIT_WINDOW_MS,
    rate_limit_max_requests: environmentValues.RATE_LIMIT_MAX_REQUESTS,
    auth_max_failed_attempts: environmentValues.AUTH_MAX_FAILED_ATTEMPTS,
    auth_account_lock_attempts: environmentValues.AUTH_ACCOUNT_LOCK_ATTEMPTS,
    auth_lockout_duration_ms: environmentValues.AUTH_LOCKOUT_DURATION_MS,
    trust_proxy: environmentValues.TRUST_PROXY,
    auth_access_token_expires_in: environmentValues.AUTH_ACCESS_TOKEN_EXPIRES_IN,
    auth_refresh_token_expires_in: environmentValues.AUTH_REFRESH_TOKEN_EXPIRES_IN,
    auth_session_max_lifetime: environmentValues.AUTH_SESSION_MAX_LIFETIME,
    auth_temporary_password_ttl: environmentValues.AUTH_TEMPORARY_PASSWORD_TTL,
    log_level: environmentValues.LOG_LEVEL,
    database_url: environmentValues.DATABASE_URL,
    bcrypt_salt_rounds: environmentValues.BCRYPT_SALT_ROUNDS,
    jwt_access_secret: environmentValues.JWT_ACCESS_SECRET,
    jwt_refresh_secret: environmentValues.JWT_REFRESH_SECRET,
    jwt_access_expires_in: environmentValues.JWT_ACCESS_EXPIRES_IN,
    jwt_refresh_expires_in: environmentValues.JWT_REFRESH_EXPIRES_IN,
    data_encryption_key: Buffer.from(environmentValues.DATA_ENCRYPTION_KEY, "base64"),
    storage_root: environmentValues.STORAGE_ROOT ?? path.resolve(process.cwd(), "storage"),
    upload_image_max_bytes: environmentValues.UPLOAD_IMAGE_MAX_BYTES,
    upload_document_max_bytes: environmentValues.UPLOAD_DOCUMENT_MAX_BYTES,
    sms_provider:
      environmentValues.SMS_PROVIDER ??
      (environmentValues.NODE_ENV === "production" ? "off" : "test"),
  });
};

const config = loadConfig();

export default config;
