import type { Response } from "express";

type ResponseMeta = Readonly<Record<string, unknown>>;

type SuccessResponseOptions<T> = Readonly<{
  statusCode: number;
  message: string;
  data: T;
  meta?: ResponseMeta;
}>;

type ErrorResponseOptions = Readonly<{
  statusCode: number;
  message: string;
  code: string;
  details?: unknown;
}>;

const sendResponse = <T>(response: Response, options: SuccessResponseOptions<T>): Response =>
  response.status(options.statusCode).json({
    success: true,
    message: options.message,
    ...(typeof response.locals.requestId === "string"
      ? { requestId: response.locals.requestId }
      : {}),
    data: options.data,
    ...(options.meta === undefined ? {} : { meta: options.meta }),
  });

const sendErrorResponse = (response: Response, options: ErrorResponseOptions): Response =>
  response.status(options.statusCode).json({
    success: false,
    message: options.message,
    ...(typeof response.locals.requestId === "string"
      ? { requestId: response.locals.requestId }
      : {}),
    error: {
      code: options.code,
      ...(options.details === undefined ? {} : { details: options.details }),
    },
  });

export { sendErrorResponse, sendResponse };
export type { ErrorResponseOptions, ResponseMeta, SuccessResponseOptions };
