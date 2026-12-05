import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import cors from "cors";
import express, { type Express } from "express";
import helmet from "helmet";
import { describe, it } from "vitest";
import { globalErrorHandler } from "../../../src/middlewares/globalErrorHandler";
import { notFoundHandler } from "../../../src/middlewares/error-handler";
import {
  clientKey,
  createCorsOptions,
  createGlobalRateLimiter,
  createLoginRateLimiters,
  loginIdentity,
  requestIdMiddleware,
} from "../../../src/middlewares/security";
import { sendResponse } from "../../../src/utility/sendResponse";

type TestResponse = Readonly<{
  status: number;
  headers: Headers;
  body: Record<string, unknown>;
}>;

const request = async (app: Express, path: string, init?: RequestInit): Promise<TestResponse> => {
  const server = app.listen(0, "127.0.0.1");

  await new Promise<void>((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });

  try {
    const address = server.address() as AddressInfo;
    const response = await fetch(`http://127.0.0.1:${address.port}${path}`, init);
    const body = (await response.json()) as Record<string, unknown>;
    return { status: response.status, headers: response.headers, body };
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

const createTestApp = (limit = 100): Express => {
  const app = express();
  app.use(requestIdMiddleware);
  app.use(helmet());
  app.use(cors(createCorsOptions(["https://allowed.example.com"])));
  app.use(
    createGlobalRateLimiter({
      windowMs: 60_000,
      limit,
      skipHealthChecks: true,
    }),
  );
  app.use(express.json({ limit: "32b" }));

  app.get("/", (_request, response) => {
    sendResponse(response, {
      statusCode: 200,
      message: "OK",
      data: { status: "ok" },
    });
  });

  app.get("/health", (_request, response) => {
    sendResponse(response, {
      statusCode: 200,
      message: "Alive",
      data: { status: "alive" },
    });
  });

  app.post("/body", (_request, response) => {
    sendResponse(response, {
      statusCode: 200,
      message: "Accepted",
      data: null,
    });
  });

  app.use(notFoundHandler);
  app.use(globalErrorHandler);
  return app;
};

describe("security middleware", () => {
  it("sets Helmet headers and a server-generated request ID", async () => {
    const response = await request(createTestApp(), "/");
    const requestId = response.headers.get("x-request-id");

    assert.equal(response.status, 200);
    assert.equal(response.headers.get("x-content-type-options"), "nosniff");
    assert.equal(response.headers.has("x-powered-by"), false);
    assert.match(requestId ?? "", /^[0-9a-f]{8}-[0-9a-f-]{27}$/i);
    assert.equal(response.body.requestId, requestId);
  });

  it("allows configured browser origins with credentials", async () => {
    const response = await request(createTestApp(), "/", {
      headers: { origin: "https://allowed.example.com" },
    });

    assert.equal(response.status, 200);
    assert.equal(
      response.headers.get("access-control-allow-origin"),
      "https://allowed.example.com",
    );
    assert.equal(response.headers.get("access-control-allow-credentials"), "true");
  });

  it("denies unconfigured browser origins using the error envelope", async () => {
    const response = await request(createTestApp(), "/", {
      headers: { origin: "https://denied.example.com" },
    });

    assert.equal(response.status, 403);
    assert.equal(response.body.success, false);
    assert.equal((response.body.error as Record<string, unknown>).code, "CORS_ORIGIN_DENIED");
    assert.equal(typeof response.body.requestId, "string");
  });

  it("allows requests without an Origin header", async () => {
    const response = await request(createTestApp(), "/");
    assert.equal(response.status, 200);
  });

  it("returns 413 without reflecting an oversized payload", async () => {
    const sensitivePayload = "sensitive-value-must-not-leak".repeat(4);
    const response = await request(createTestApp(), "/body", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ value: sensitivePayload }),
    });

    assert.equal(response.status, 413);
    assert.equal(response.body.success, false);
    assert.equal((response.body.error as Record<string, unknown>).code, "PAYLOAD_TOO_LARGE");
    assert.doesNotMatch(JSON.stringify(response.body), new RegExp(sensitivePayload));
  });

  it("enforces the configured request limit", async () => {
    const app = createTestApp(2);

    assert.equal((await request(app, "/")).status, 200);
    assert.equal((await request(app, "/")).status, 200);

    const limited = await request(app, "/");
    assert.equal(limited.status, 429);
    assert.equal(limited.body.success, false);
    assert.equal((limited.body.error as Record<string, unknown>).code, "RATE_LIMIT_EXCEEDED");
  });

  it("does not rate-limit health probes", async () => {
    const app = createTestApp(1);

    assert.equal((await request(app, "/health")).status, 200);
    assert.equal((await request(app, "/health")).status, 200);
  });
});

describe("rate-limit keys (security review 2026-11-24)", () => {
  const fakeRequest = (headers: Record<string, string>, ip = "10.0.0.7", body?: unknown) =>
    ({ headers, ip, body }) as unknown as import("express").Request;

  it("counts signed-in requests per token and anonymous requests per IP", () => {
    const a = clientKey(fakeRequest({ authorization: `Bearer ${"a".repeat(40)}` }));
    const b = clientKey(fakeRequest({ authorization: `Bearer ${"b".repeat(40)}` }));
    assert.match(a, /^t:[0-9a-f]{32}$/);
    assert.notEqual(a, b, "two staff behind one office IP get separate buckets");
    assert.equal(clientKey(fakeRequest({})), "ip:10.0.0.7");
  });

  it("normalises the login identity for the per-account login limit", () => {
    assert.equal(
      loginIdentity(fakeRequest({}, "1.1.1.1", { identity: "  Admin@Example.ORG " })),
      "admin@example.org",
    );
    assert.equal(loginIdentity(fakeRequest({}, "1.1.1.1", {})), "");
    assert.equal(loginIdentity(fakeRequest({}, "1.1.1.1", undefined)), "");
  });

  it("limits failed logins per client and account, not per account alone", async () => {
    const app = express();
    app.use(express.json());
    const [, perAccount] = createLoginRateLimiters();
    app.post("/login", perAccount as express.RequestHandler, (_request, response) => {
      response.status(401).json({ success: false });
    });
    app.use(globalErrorHandler);
    const attempt = (identity: string) =>
      request(app, "/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ identity, password: "wrong" }),
      });
    for (let index = 0; index < 5; index += 1) {
      assert.equal((await attempt("victim@example.org")).status, 401);
    }
    assert.equal((await attempt("victim@example.org")).status, 429);
    // Another account from the same client is still allowed.
    assert.equal((await attempt("other@example.org")).status, 401);
  });
});
