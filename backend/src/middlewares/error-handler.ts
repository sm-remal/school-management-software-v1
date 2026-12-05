import type { RequestHandler } from "express";
import { AppError } from "../utility/AppError";
import { responseMessages } from "../utility/responseMessages";

const notFoundHandler: RequestHandler = (_request, _response, next) => {
  next(
    new AppError(404, responseMessages.routeNotFound, {
      code: "ROUTE_NOT_FOUND",
    }),
  );
};

export { notFoundHandler };
