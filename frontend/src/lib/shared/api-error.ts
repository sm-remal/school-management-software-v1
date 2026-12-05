type ApiErrorOptions = Readonly<{
  status: number;
  code: string;
  requestId?: string;
  details?: unknown;
  cause?: unknown;
}>;

class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly requestId?: string;
  readonly details?: unknown;

  constructor(message: string, options: ApiErrorOptions) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = "ApiError";
    this.status = options.status;
    this.code = options.code;

    if (options.requestId !== undefined) {
      this.requestId = options.requestId;
    }

    if (options.details !== undefined) {
      this.details = options.details;
    }
  }
}

export { ApiError };
export type { ApiErrorOptions };
