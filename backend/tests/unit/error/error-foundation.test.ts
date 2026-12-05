import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import express, { type Express } from "express";
import { describe, it } from "vitest";
import { globalErrorHandler } from "../../../src/middlewares/globalErrorHandler";
import { notFoundHandler } from "../../../src/middlewares/error-handler";
import { AppError } from "../../../src/utility/AppError";
import { asyncHandler } from "../../../src/utility/asyncHandler";
import { sendResponse } from "../../../src/utility/sendResponse";

const request = async (
  app: Express,
  path: string,
  init?: RequestInit,
): Promise<{ status: number; body: Record<string, unknown> }> => {
  const server = app.listen(0, "127.0.0.1");

  await new Promise<void>((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });

  try {
    const address = server.address() as AddressInfo;
    const response = await fetch(`http://127.0.0.1:${address.port}${path}`, init);
    const body = (await response.json()) as Record<string, unknown>;
    return { status: response.status, body };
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
};

const createTestApp = (): Express => {
  const app = express();
  app.use(express.json());

  app.get("/success", (_request, response) => {
    sendResponse(response, {
      statusCode: 200,
      message: "Success",
      data: { value: 42 },
      meta: { source: "test" },
    });
  });

  app.get(
    "/operational-error",
    asyncHandler(async () => {
      throw new AppError(422, "The request cannot be processed", {
        code: "UNPROCESSABLE_REQUEST",
        details: { field: "example" },
      });
    }),
  );

  app.get(
    "/unexpected-error",
    asyncHandler(async () => {
      throw new Error("database password must not reach the response");
    }),
  );

  app.post("/json", (_request, response) => {
    sendResponse(response, {
      statusCode: 200,
      message: "Valid JSON",
      data: null,
    });
  });

  app.use(notFoundHandler);
  app.use(globalErrorHandler);
  return app;
};

describe("error and response foundation", () => {
  it("creates a typed operational AppError", () => {
    const error = new AppError(409, "Conflict", { code: "CONFLICT" });

    assert.equal(error.statusCode, 409);
    assert.equal(error.code, "CONFLICT");
    assert.equal(error.isOperational, true);
    assert.equal(error.name, "AppError");
  });

  it("rejects invalid AppError status codes", () => {
    assert.throws(() => new AppError(200, "Not an error"), TypeError);
  });

  it("returns the standard success envelope", async () => {
    const response = await request(createTestApp(), "/success");

    assert.equal(response.status, 200);
    assert.equal(response.body.success, true);
    assert.deepEqual(response.body.data, { value: 42 });
    assert.deepEqual(response.body.meta, { source: "test" });
  });

  it("forwards rejected async handlers as operational errors", async () => {
    const response = await request(createTestApp(), "/operational-error");

    assert.equal(response.status, 422);
    assert.equal(response.body.success, false);
    assert.equal(response.body.message, "The request cannot be processed");
    assert.deepEqual(response.body.error, {
      code: "UNPROCESSABLE_REQUEST",
      details: { field: "example" },
    });
  });

  it("returns a safe 404 envelope for unknown routes", async () => {
    const response = await request(createTestApp(), "/does-not-exist");

    assert.equal(response.status, 404);
    assert.equal(response.body.success, false);
    assert.deepEqual(response.body.error, { code: "ROUTE_NOT_FOUND" });
  });

  it("does not expose unexpected error messages or stacks", async () => {
    const response = await request(createTestApp(), "/unexpected-error");
    const serializedBody = JSON.stringify(response.body);

    assert.equal(response.status, 500);
    assert.equal(response.body.success, false);
    assert.deepEqual(response.body.error, { code: "INTERNAL_SERVER_ERROR" });
    assert.doesNotMatch(serializedBody, /database password/);
    assert.doesNotMatch(serializedBody, /stack/i);
  });

  it("returns a controlled 400 response for malformed JSON", async () => {
    const response = await request(createTestApp(), "/json", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{invalid-json",
    });

    assert.equal(response.status, 400);
    assert.equal(response.body.success, false);
    assert.deepEqual(response.body.error, { code: "INVALID_JSON" });
  });
});
