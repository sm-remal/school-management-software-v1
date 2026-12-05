import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import express from "express";
import { afterAll, describe, it } from "vitest";

const originalEnvironment = { ...process.env };

Object.assign(process.env, {
  NODE_ENV: "test",
  PORT: "5001",
  APP_URL: "http://localhost:3000",
  DATABASE_URL: "postgresql://user:password@localhost:5432/markajul_test",
  BCRYPT_SALT_ROUNDS: "12",
  JWT_ACCESS_SECRET: "a".repeat(32),
  JWT_ACCESS_EXPIRES_IN: "15m",
  JWT_REFRESH_SECRET: "r".repeat(32),
  JWT_REFRESH_EXPIRES_IN: "7d",
});

afterAll(() => {
  for (const key of Object.keys(process.env)) {
    if (!(key in originalEnvironment)) {
      delete process.env[key];
    }
  }

  Object.assign(process.env, originalEnvironment);
});

const { createHealthRouter } = await import("../../../src/modules/health/health.routes");

const requestHealthEndpoint = async (
  path: string,
  readinessCheck: () => Promise<boolean>,
): Promise<{ status: number; body: Record<string, unknown> }> => {
  const testApp = express();
  testApp.use("/health", createHealthRouter(readinessCheck));

  const server = testApp.listen(0, "127.0.0.1");

  await new Promise<void>((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });

  try {
    const address = server.address() as AddressInfo;
    const response = await fetch(`http://127.0.0.1:${address.port}${path}`);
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

describe("health routes", () => {
  it("reports process liveness without querying the database", async () => {
    let readinessChecks = 0;
    const response = await requestHealthEndpoint("/health", async () => {
      readinessChecks += 1;
      return true;
    });

    assert.equal(response.status, 200);
    assert.equal(response.body.success, true);
    assert.equal((response.body.data as Record<string, unknown>).status, "alive");
    assert.equal(readinessChecks, 0);
  });

  it("reports ready when the database check succeeds", async () => {
    const response = await requestHealthEndpoint("/health/ready", async () => true);

    assert.equal(response.status, 200);
    assert.equal(response.body.success, true);
    assert.equal((response.body.data as Record<string, unknown>).status, "ready");
    const data = response.body.data as Record<string, unknown>;
    assert.deepEqual((data.checks as Record<string, unknown>).database, "up");
  });

  it("returns 503 when the database check reports unavailable", async () => {
    const response = await requestHealthEndpoint("/health/ready", async () => false);

    assert.equal(response.status, 503);
    assert.equal(response.body.success, false);
    const error = response.body.error as Record<string, unknown>;
    assert.equal(error.code, "SERVICE_NOT_READY");
    const details = error.details as Record<string, unknown>;
    assert.equal(details.status, "not_ready");
    assert.deepEqual((details.checks as Record<string, unknown>).database, "down");
  });

  it("returns 503 without leaking an error when the check throws", async () => {
    const response = await requestHealthEndpoint("/health/ready", async () => {
      throw new Error("database credentials must never reach the response");
    });

    assert.equal(response.status, 503);
    assert.equal(response.body.success, false);
    assert.equal((response.body.error as Record<string, unknown>).code, "SERVICE_NOT_READY");
    assert.doesNotMatch(
      JSON.stringify(response.body),
      /database credentials must never reach the response/,
    );
  });
});
