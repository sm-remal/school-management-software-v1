import assert from "node:assert/strict";
import { afterAll, describe, it } from "vitest";

const originalEnvironment = { ...process.env };

const validEnvironment: NodeJS.ProcessEnv = {
  NODE_ENV: "test",
  PORT: "5001",
  APP_URL: "http://localhost:3000",
  DATABASE_URL: "postgresql://user:password@localhost:5432/markajul_test",
  BCRYPT_SALT_ROUNDS: "12",
  JWT_ACCESS_SECRET: "a".repeat(32),
  JWT_ACCESS_EXPIRES_IN: "15m",
  JWT_REFRESH_SECRET: "r".repeat(32),
  JWT_REFRESH_EXPIRES_IN: "7d",
  DATA_ENCRYPTION_KEY: "BwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwc=",
};

Object.assign(process.env, validEnvironment);

afterAll(() => {
  for (const key of Object.keys(process.env)) {
    if (!(key in originalEnvironment)) {
      delete process.env[key];
    }
  }

  Object.assign(process.env, originalEnvironment);
});

const { ConfigValidationError, loadConfig } = await import("../../../src/config/index");

describe("loadConfig", () => {
  it("returns a typed immutable configuration", () => {
    const config = loadConfig(validEnvironment);

    assert.equal(config.node_env, "test");
    assert.equal(config.port, 5001);
    assert.equal(config.bcrypt_salt_rounds, 12);
    assert.equal(config.jwt_access_expires_in, "15m");
    assert.deepEqual(config.cors_allowed_origins, ["http://localhost:3000"]);
    assert.equal(Object.isFrozen(config), true);
    assert.equal(Object.isFrozen(config.cors_allowed_origins), true);
  });

  it("applies safe defaults for NODE_ENV and PORT", () => {
    const environment = { ...validEnvironment };
    delete environment.NODE_ENV;
    delete environment.PORT;

    const config = loadConfig(environment);

    assert.equal(config.node_env, "development");
    assert.equal(config.port, 5000);
    assert.equal(config.request_body_limit, "1mb");
    assert.equal(config.rate_limit_window_ms, 900000);
    assert.equal(config.rate_limit_max_requests, 200);
    assert.equal(config.log_level, "info");
  });

  it("supports legacy JWT secret names without preferring them", () => {
    const environment = { ...validEnvironment };
    delete environment.JWT_ACCESS_SECRET;
    delete environment.JWT_REFRESH_SECRET;
    environment.JWT_ACCESS_SECRETE = "l".repeat(32);
    environment.JWT_REFRESH_SECRETE = "g".repeat(32);

    const config = loadConfig(environment);

    assert.equal(config.jwt_access_secret, "l".repeat(32));
    assert.equal(config.jwt_refresh_secret, "g".repeat(32));
  });

  it("prefers correctly spelled JWT secret names over legacy aliases", () => {
    const environment = {
      ...validEnvironment,
      JWT_ACCESS_SECRETE: "l".repeat(32),
      JWT_REFRESH_SECRETE: "g".repeat(32),
    };

    const config = loadConfig(environment);

    assert.equal(config.jwt_access_secret, validEnvironment.JWT_ACCESS_SECRET);
    assert.equal(config.jwt_refresh_secret, validEnvironment.JWT_REFRESH_SECRET);
  });

  it("reports missing variables without exposing secret values", () => {
    const environment = { ...validEnvironment };
    delete environment.APP_URL;
    delete environment.JWT_ACCESS_SECRET;

    assert.throws(
      () => loadConfig(environment),
      (error: unknown) => {
        assert.equal(error instanceof ConfigValidationError, true);
        assert.match((error as Error).message, /APP_URL/);
        assert.match((error as Error).message, /JWT_ACCESS_SECRET/);
        assert.doesNotMatch((error as Error).message, /a{32}/);
        return true;
      },
    );
  });

  it("rejects malformed URLs, durations, ports, and bcrypt rounds", () => {
    const environment = {
      ...validEnvironment,
      PORT: "70000",
      APP_URL: "localhost",
      DATABASE_URL: "mysql://localhost/database",
      BCRYPT_SALT_ROUNDS: "4",
      JWT_ACCESS_EXPIRES_IN: "soon",
      CORS_ALLOWED_ORIGINS: "file:///tmp/not-allowed",
      REQUEST_BODY_LIMIT: "unlimited",
      RATE_LIMIT_WINDOW_MS: "100",
      RATE_LIMIT_MAX_REQUESTS: "0",
      LOG_LEVEL: "verbose",
    };

    assert.throws(
      () => loadConfig(environment),
      (error: unknown) => {
        const message = (error as Error).message;
        assert.match(message, /PORT/);
        assert.match(message, /APP_URL/);
        assert.match(message, /DATABASE_URL/);
        assert.match(message, /BCRYPT_SALT_ROUNDS/);
        assert.match(message, /JWT_ACCESS_EXPIRES_IN/);
        assert.match(message, /CORS_ALLOWED_ORIGINS/);
        assert.match(message, /REQUEST_BODY_LIMIT/);
        assert.match(message, /RATE_LIMIT_WINDOW_MS/);
        assert.match(message, /RATE_LIMIT_MAX_REQUESTS/);
        assert.match(message, /LOG_LEVEL/);
        return true;
      },
    );
  });

  it("normalizes and deduplicates an explicit CORS allowlist", () => {
    const config = loadConfig({
      ...validEnvironment,
      CORS_ALLOWED_ORIGINS:
        "https://app.example.com/, http://localhost:3000, https://app.example.com",
    });

    assert.deepEqual(config.cors_allowed_origins, [
      "https://app.example.com",
      "http://localhost:3000",
    ]);
  });
});
