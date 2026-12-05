type AppErrorOptions = Readonly<{
  code?: string;
  details?: unknown;
  cause?: unknown;
}>;

class AppError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly details?: unknown;
  readonly isOperational = true;

  constructor(statusCode: number, message: string, options: AppErrorOptions = {}) {
    super(message);

    if (!Number.isInteger(statusCode) || statusCode < 400 || statusCode > 599) {
      throw new TypeError("AppError statusCode must be an integer from 400 to 599");
    }

    this.name = "AppError";
    this.statusCode = statusCode;
    this.code = options.code ?? "APPLICATION_ERROR";

    if (options.details !== undefined) {
      this.details = options.details;
    }

    if (options.cause !== undefined) {
      this.cause = options.cause;
    }

    Error.captureStackTrace?.(this, AppError);
  }
}

export { AppError };
export type { AppErrorOptions };
