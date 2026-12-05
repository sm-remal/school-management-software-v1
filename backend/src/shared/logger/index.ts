import type { RequestHandler, Response } from "express";
import pino, { type DestinationStream, type Logger, type LoggerOptions } from "pino";
import config from "../../config";
import { AppError } from "../../utility/AppError";

const redactedValue = "[REDACTED]";

const redactPaths = [
  "password",
  "passwordHash",
  "token",
  "tokenHash",
  "accessToken",
  "refreshToken",
  "secret",
  "database_url",
  "data_encryption_key",
  "birthCertificateNo",
  "*.data_encryption_key",
  "*.birthCertificateNo",
  "*.*.birthCertificateNo",
  "*.password",
  "*.passwordHash",
  "*.token",
  "*.tokenHash",
  "*.accessToken",
  "*.refreshToken",
  "*.secret",
  "*.database_url",
  "*.*.password",
  "*.*.passwordHash",
  "*.*.token",
  "*.*.tokenHash",
  "*.*.accessToken",
  "*.*.refreshToken",
  "*.*.secret",
  "request.headers.authorization",
  "request.headers.cookie",
  "response.headers['set-cookie']",
  "req.headers.authorization",
  "req.headers.cookie",
  "res.headers['set-cookie']",
] as const;

const loggerOptions: LoggerOptions = {
  level: config.log_level,
  base: {
    service: "markajul-furkan-backend",
    environment: config.node_env,
  },
  timestamp: pino.stdTimeFunctions.isoTime,
  redact: {
    paths: [...redactPaths],
    censor: redactedValue,
  },
};

type CreateLoggerOptions = Readonly<{
  level?: string;
}>;

const createLogger = (
  destination?: DestinationStream,
  options: CreateLoggerOptions = {},
): Logger => {
  const resolvedOptions: LoggerOptions = {
    ...loggerOptions,
    level: options.level ?? config.log_level,
  };

  return destination === undefined ? pino(resolvedOptions) : pino(resolvedOptions, destination);
};

const logger = createLogger();

type SafeError = Readonly<{
  type: string;
  code?: string;
  statusCode?: number;
  message?: string;
  operational?: boolean;
}>;

const serializeError = (error: unknown): SafeError => {
  if (error instanceof AppError) {
    return {
      type: error.name,
      code: error.code,
      statusCode: error.statusCode,
      message: error.message,
      operational: true,
    };
  }

  if (error instanceof Error) {
    const errorCode = "code" in error && typeof error.code === "string" ? error.code : undefined;

    return {
      type: error.name || "Error",
      ...(errorCode === undefined ? {} : { code: errorCode }),
    };
  }

  return { type: "UnknownError" };
};

const isLogger = (value: unknown): value is Logger =>
  typeof value === "object" &&
  value !== null &&
  "info" in value &&
  typeof value.info === "function" &&
  "child" in value &&
  typeof value.child === "function";

const getRequestLogger = (response: Response): Logger => {
  const responseLogger: unknown = response.locals.logger;

  if (isLogger(responseLogger)) {
    return responseLogger;
  }

  const requestId: unknown = response.locals.requestId;
  return typeof requestId === "string" ? logger.child({ requestId }) : logger;
};

const createRequestLoggerMiddleware =
  (rootLogger: Logger = logger): RequestHandler =>
  (request, response, next) => {
    const requestId =
      typeof response.locals.requestId === "string" ? response.locals.requestId : "unassigned";
    const requestLogger = rootLogger.child({ requestId });
    const startedAt = process.hrtime.bigint();
    const requestMethod = request.method;
    const requestPath = request.path;
    let completed = false;

    response.locals.logger = requestLogger;

    const writeCompletionLog = (event: string): void => {
      if (completed) {
        return;
      }

      completed = true;
      const durationNanoseconds = process.hrtime.bigint() - startedAt;
      const durationMs = Number(durationNanoseconds) / 1_000_000;

      requestLogger.info(
        {
          event,
          http: {
            method: requestMethod,
            path: requestPath,
            statusCode: response.statusCode,
          },
          durationMs: Number(durationMs.toFixed(3)),
        },
        "HTTP request completed",
      );
    };

    response.once("finish", () => writeCompletionLog("http.request.completed"));
    response.once("close", () => {
      if (!response.writableEnded) {
        writeCompletionLog("http.request.aborted");
      }
    });

    next();
  };

export {
  createLogger,
  createRequestLoggerMiddleware,
  getRequestLogger,
  logger,
  redactedValue,
  serializeError,
};
export type { SafeError };
