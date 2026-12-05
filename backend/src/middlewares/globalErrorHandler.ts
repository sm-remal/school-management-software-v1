import type { ErrorRequestHandler } from "express";
import { getRequestLogger, serializeError } from "../shared/logger";
import { AppError } from "../utility/AppError";
import { responseMessages } from "../utility/responseMessages";
import { sendErrorResponse } from "../utility/sendResponse";

const isInvalidJsonError = (error: unknown): boolean =>
  error instanceof SyntaxError && typeof error === "object" && error !== null && "body" in error;

const isPayloadTooLargeError = (error: unknown): boolean =>
  typeof error === "object" &&
  error !== null &&
  (("type" in error && error.type === "entity.too.large") ||
    ("status" in error && error.status === 413));

const globalErrorHandler: ErrorRequestHandler = (error: unknown, _request, response, next) => {
  if (response.headersSent) {
    next(error);
    return;
  }

  if (error instanceof AppError) {
    sendErrorResponse(response, {
      statusCode: error.statusCode,
      message: error.message,
      code: error.code,
      ...(error.details === undefined ? {} : { details: error.details }),
    });
    return;
  }

  if (isInvalidJsonError(error)) {
    sendErrorResponse(response, {
      statusCode: 400,
      message: responseMessages.invalidJson,
      code: "INVALID_JSON",
    });
    return;
  }

  if (isPayloadTooLargeError(error)) {
    sendErrorResponse(response, {
      statusCode: 413,
      message: responseMessages.payloadTooLarge,
      code: "PAYLOAD_TOO_LARGE",
    });
    return;
  }

  // Structured/redacted logging will replace this minimal diagnostic in the
  // logging phase. Never log the unknown error message or stack here because
  // either may contain credentials or personal data.
  getRequestLogger(response).error(
    {
      event: "http.request.failed",
      error: serializeError(error),
      http: {
        method: _request.method,
        path: _request.path,
        statusCode: 500,
      },
    },
    "Unhandled request error",
  );

  sendErrorResponse(response, {
    statusCode: 500,
    message: responseMessages.internalServerError,
    code: "INTERNAL_SERVER_ERROR",
  });
};

export { globalErrorHandler };
