import type { Request, RequestHandler, Response } from "express";
import type { z, ZodIssue, ZodType } from "zod";
import { AppError } from "../utility/AppError";
import { asyncHandler } from "../utility/asyncHandler";
import { responseMessages } from "../utility/responseMessages";

const requestSources = ["body", "params", "query", "headers"] as const;

type RequestSource = (typeof requestSources)[number];
type RequestValidationSchema = Partial<Record<RequestSource, ZodType>>;

type ValidatedRequest<TSchema extends RequestValidationSchema> = Readonly<{
  [TSource in keyof TSchema]: TSchema[TSource] extends ZodType ? z.output<TSchema[TSource]> : never;
}>;

type ValidationIssue = Readonly<{
  source: RequestSource;
  path: string;
  code: string;
  message: string;
}>;

const formatIssues = (source: RequestSource, issues: readonly ZodIssue[]): ValidationIssue[] =>
  issues.map((issue) => ({
    source,
    path: issue.path.map(String).join("."),
    code: issue.code,
    message: issue.message,
  }));

const readRequestSource = (request: Request, source: RequestSource): unknown => request[source];

const validateRequest = <TSchema extends RequestValidationSchema>(
  schema: TSchema,
): RequestHandler =>
  asyncHandler(async (request, response, next) => {
    const validatedRequest: Partial<Record<RequestSource, unknown>> = {};
    const validationIssues: ValidationIssue[] = [];

    for (const source of requestSources) {
      const sourceSchema = schema[source];

      if (!sourceSchema) {
        continue;
      }

      const result = await sourceSchema.safeParseAsync(readRequestSource(request, source));

      if (!result.success) {
        validationIssues.push(...formatIssues(source, result.error.issues));
        continue;
      }

      validatedRequest[source] = result.data;
    }

    if (validationIssues.length > 0) {
      throw new AppError(400, responseMessages.validationFailed, {
        code: "VALIDATION_ERROR",
        details: { issues: validationIssues },
      });
    }

    response.locals.validatedRequest = Object.freeze(validatedRequest);
    next();
  });

const getValidatedRequest = <TSchema extends RequestValidationSchema>(
  response: Response,
): ValidatedRequest<TSchema> => {
  const validatedRequest: unknown = response.locals.validatedRequest;

  if (
    typeof validatedRequest !== "object" ||
    validatedRequest === null ||
    Array.isArray(validatedRequest)
  ) {
    throw new Error("Validated request data is unavailable; validateRequest must run first");
  }

  return validatedRequest as ValidatedRequest<TSchema>;
};

export { getValidatedRequest, validateRequest };
export type { RequestSource, RequestValidationSchema, ValidatedRequest, ValidationIssue };
