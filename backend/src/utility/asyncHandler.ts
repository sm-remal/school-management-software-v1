import type { RequestHandler } from "express";

type AsyncRequestHandler = (...parameters: Parameters<RequestHandler>) => Promise<unknown>;

const asyncHandler =
  (handler: AsyncRequestHandler): RequestHandler =>
  (request, response, next) => {
    void Promise.resolve(handler(request, response, next)).catch(next);
  };

export { asyncHandler };
export type { AsyncRequestHandler };
