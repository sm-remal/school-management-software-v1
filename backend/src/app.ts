/// <reference types="node" />
/// <reference path="./types/express.d.ts" />
import cookieParser from "cookie-parser";
import express, { type Application, type Request, type Response } from "express";
import cors from "cors";
import helmet from "helmet";
import config from "./config";
import { globalErrorHandler } from "./middlewares/globalErrorHandler";
import { notFoundHandler } from "./middlewares/error-handler";
import {
  createCorsOptions,
  createGlobalRateLimiter,
  requestIdMiddleware,
} from "./middlewares/security";
import healthRouter from "./modules/health/health.routes";
import v1Router from "./routes/v1.routes";
import { createRequestLoggerMiddleware } from "./shared/logger";
import { responseMessages } from "./utility/responseMessages";
import { sendResponse } from "./utility/sendResponse";

const app: Application = express();

// Security and request-processing middleware. Keep this order so every
// response, including CORS/rate/body-parser errors, receives a request ID.
// Behind a reverse proxy, request.ip must be the real client address, or every
// client would share one rate-limit bucket (security review 2026-11-24).
app.set("trust proxy", config.trust_proxy);
app.use(requestIdMiddleware);
app.use(createRequestLoggerMiddleware());
app.use(helmet());
app.use(cors(createCorsOptions(config.cors_allowed_origins)));
app.use(createGlobalRateLimiter());
app.use(express.json({ limit: config.request_body_limit }));
app.use(
  express.urlencoded({
    extended: true,
    limit: config.request_body_limit,
    parameterLimit: 1_000,
  }),
);
app.use(cookieParser());

// Infrastructure routes intentionally remain outside API versioning.
app.use("/health", healthRouter);

// Business modules are mounted under this stable versioned API boundary.
app.use("/api/v1", v1Router);

// Service root retained for deployment and backwards-compatibility checks.
app.get("/", (_request: Request, response: Response) => {
  sendResponse(response, {
    statusCode: 200,
    message: responseMessages.serverRunning,
    data: { status: "running" },
  });
});

app.use(notFoundHandler);
app.use(globalErrorHandler);

export default app;
