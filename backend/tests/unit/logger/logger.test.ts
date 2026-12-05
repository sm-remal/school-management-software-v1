import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import express from "express";
import type { DestinationStream } from "pino";
import { describe, it } from "vitest";
import { requestIdMiddleware } from "../../../src/middlewares/security";
import {
  createLogger,
  createRequestLoggerMiddleware,
  redactedValue,
  serializeError,
} from "../../../src/shared/logger";
import { AppError } from "../../../src/utility/AppError";
import { sendResponse } from "../../../src/utility/sendResponse";

const createCaptureDestination = (): {
  destination: DestinationStream;
  entries: Array<Record<string, unknown>>;
} => {
  const entries: Array<Record<string, unknown>> = [];

  return {
    entries,
    destination: {
      write(message: string) {
        entries.push(JSON.parse(message) as Record<string, unknown>);
      },
    },
  };
};

describe("structured logger", () => {
  it("writes JSON with service and environment context", () => {
    const capture = createCaptureDestination();
    const testLogger = createLogger(capture.destination, { level: "info" });

    testLogger.info({ event: "test.event" }, "Test event");

    assert.equal(capture.entries.length, 1);
    assert.equal(capture.entries[0]?.service, "markajul-furkan-backend");
    assert.equal(capture.entries[0]?.event, "test.event");
    assert.equal(typeof capture.entries[0]?.time, "string");
  });

  it("redacts credentials, cookies, passwords, tokens, and secrets", () => {
    const capture = createCaptureDestination();
    const testLogger = createLogger(capture.destination, { level: "info" });

    testLogger.info({
      password: "password-value",
      profile: {
        token: "token-value",
        passwordHash: "hash-value",
      },
      req: {
        headers: {
          authorization: "Bearer access-token",
          cookie: "session=secret",
        },
      },
    });

    const serialized = JSON.stringify(capture.entries[0]);
    assert.doesNotMatch(
      serialized,
      /password-value|token-value|hash-value|access-token|session=secret/,
    );
    assert.ok(serialized.includes(redactedValue));
  });

  it("serializes unexpected errors without message or stack", () => {
    const unexpected = serializeError(new Error("DATABASE_URL=postgresql://secret-host/private"));
    const operational = serializeError(
      new AppError(403, "Request origin is not allowed", {
        code: "CORS_ORIGIN_DENIED",
      }),
    );

    assert.deepEqual(unexpected, { type: "Error" });
    assert.deepEqual(operational, {
      type: "AppError",
      code: "CORS_ORIGIN_DENIED",
      statusCode: 403,
      message: "Request origin is not allowed",
      operational: true,
    });
  });

  it("logs request ID, method, path, status, and duration without query values", async () => {
    const capture = createCaptureDestination();
    const testLogger = createLogger(capture.destination, { level: "info" });
    const app = express();
    const router = express.Router();

    app.use(requestIdMiddleware);
    app.use(createRequestLoggerMiddleware(testLogger));
    router.get("/", (_request, response) => {
      sendResponse(response, {
        statusCode: 200,
        message: "OK",
        data: null,
      });
    });
    app.use("/example", router);

    const server = app.listen(0, "127.0.0.1");
    await new Promise<void>((resolve, reject) => {
      server.once("listening", resolve);
      server.once("error", reject);
    });

    try {
      const address = server.address() as AddressInfo;
      const response = await fetch(
        `http://127.0.0.1:${address.port}/example?token=must-not-be-logged`,
      );
      const body = (await response.json()) as Record<string, unknown>;
      await new Promise<void>((resolve) => setImmediate(resolve));

      const requestLog = capture.entries.find((entry) => entry.event === "http.request.completed");
      assert.ok(requestLog);
      assert.equal(requestLog.requestId, body.requestId);

      const http = requestLog.http as Record<string, unknown>;
      assert.equal(http.method, "GET");
      assert.equal(http.path, "/example");
      assert.equal(http.statusCode, 200);
      assert.equal(typeof requestLog.durationMs, "number");
      assert.doesNotMatch(JSON.stringify(requestLog), /must-not-be-logged/);
    } finally {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => {
          if (error) {
            reject(error);
            return;
          }
          resolve();
        });
      });
    }
  });
});
