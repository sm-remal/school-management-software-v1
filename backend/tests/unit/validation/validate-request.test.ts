import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import express, { type Express } from "express";
import { describe, it } from "vitest";
import { z } from "zod";
import { globalErrorHandler } from "../../../src/middlewares/globalErrorHandler";
import { notFoundHandler } from "../../../src/middlewares/error-handler";
import { getValidatedRequest, validateRequest } from "../../../src/middlewares/validate-request";
import { sendResponse } from "../../../src/utility/sendResponse";

const studentRequestSchema = {
  params: z.object({
    studentId: z.string().uuid(),
  }),
  query: z
    .object({
      page: z.coerce.number().int().positive().default(1),
    })
    .strict(),
  body: z
    .object({
      name: z.string().trim().min(2).max(100),
    })
    .strict(),
  headers: z.object({
    "x-branch-code": z
      .string()
      .trim()
      .min(1)
      .transform((value) => value.toUpperCase()),
  }),
} satisfies Parameters<typeof validateRequest>[0];

const asyncValidationSchema = {
  body: z.object({
    code: z.string().refine(async (value) => value === "approved", {
      message: "Code is not approved",
    }),
  }),
} satisfies Parameters<typeof validateRequest>[0];

const createTestApp = (): Express => {
  const app = express();
  app.use(express.json());

  app.post("/students/:studentId", validateRequest(studentRequestSchema), (_request, response) => {
    const validated = getValidatedRequest<typeof studentRequestSchema>(response);

    sendResponse(response, {
      statusCode: 200,
      message: "Validated",
      data: validated,
    });
  });

  app.post("/async-validation", validateRequest(asyncValidationSchema), (_request, response) => {
    const validated = getValidatedRequest<typeof asyncValidationSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Validated",
      data: validated,
    });
  });

  app.get("/missing-validation", (_request, response) => {
    getValidatedRequest(response);
  });

  app.use(notFoundHandler);
  app.use(globalErrorHandler);
  return app;
};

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

describe("validateRequest", () => {
  it("validates and transforms body, params, query, and headers", async () => {
    const studentId = "9fc6b557-bec7-41a3-82b8-6f5afb7be5df";
    const response = await request(createTestApp(), `/students/${studentId}?page=2`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-branch-code": " mugda ",
      },
      body: JSON.stringify({ name: "  Rahim  " }),
    });

    assert.equal(response.status, 200);
    assert.equal(response.body.success, true);

    const data = response.body.data as {
      body: Record<string, unknown>;
      params: Record<string, unknown>;
      query: Record<string, unknown>;
      headers: Record<string, unknown>;
    };
    assert.deepEqual(data.body, { name: "Rahim" });
    assert.deepEqual(data.params, { studentId });
    assert.deepEqual(data.query, { page: 2 });
    assert.equal(data.headers["x-branch-code"], "MUGDA");
  });

  it("returns sanitized issues for every invalid request source", async () => {
    const sensitiveValue = "sensitive-value-must-not-leak";
    const response = await request(createTestApp(), "/students/not-a-uuid?page=0", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-branch-code": "",
      },
      body: JSON.stringify({ name: "x", privateValue: sensitiveValue }),
    });

    assert.equal(response.status, 400);
    assert.equal(response.body.success, false);
    assert.equal(response.body.message, "Request validation failed");

    const error = response.body.error as Record<string, unknown>;
    assert.equal(error.code, "VALIDATION_ERROR");
    assert.doesNotMatch(JSON.stringify(response.body), new RegExp(sensitiveValue));

    const details = error.details as { issues: Array<{ source: string }> };
    const sources = new Set(details.issues.map((issue) => issue.source));
    assert.deepEqual([...sources].sort(), ["body", "headers", "params", "query"].sort());
  });

  it("supports asynchronous Zod refinements", async () => {
    const response = await request(createTestApp(), "/async-validation", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ code: "rejected" }),
    });

    assert.equal(response.status, 400);
    assert.equal(response.body.success, false);
    assert.equal((response.body.error as Record<string, unknown>).code, "VALIDATION_ERROR");
  });

  it("fails safely when a controller reads validation data without middleware", async () => {
    const response = await request(createTestApp(), "/missing-validation");

    assert.equal(response.status, 500);
    assert.equal(response.body.success, false);
    assert.deepEqual(response.body.error, { code: "INTERNAL_SERVER_ERROR" });
    assert.doesNotMatch(JSON.stringify(response.body), /validateRequest must run first/);
  });
});
