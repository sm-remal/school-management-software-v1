import assert from "node:assert/strict";
import request from "supertest";
import { describe, it } from "vitest";
import app from "../../src/app";

describe("application integration", () => {
  it("serves the standard root response with security headers and request ID", async () => {
    const response = await request(app).get("/").expect(200);

    assert.equal(response.body.success, true);
    assert.equal(response.body.data.status, "running");
    assert.equal(response.headers["x-content-type-options"], "nosniff");
    assert.equal(response.headers["x-powered-by"], undefined);
    assert.equal(response.body.requestId, response.headers["x-request-id"]);
  });

  it("serves liveness without requiring a database query", async () => {
    const response = await request(app).get("/health").expect(200);
    const versionedHealth = await request(app).get("/api/v1/health").expect(404);

    assert.equal(response.body.success, true);
    assert.equal(response.body.data.status, "alive");
    assert.equal(versionedHealth.body.error.code, "ROUTE_NOT_FOUND");
  });

  it("serves the versioned API entry point", async () => {
    const response = await request(app).get("/api/v1").expect(200);

    assert.equal(response.body.success, true);
    assert.equal(response.body.data.version, "v1");
    assert.equal(response.body.data.status, "available");
    assert.equal(response.body.data.documentation.index, "/api/v1/docs");
    assert.equal(response.body.data.documentation.openapi, "/api/v1/docs/openapi.json");
  });

  it("serves the API documentation index and valid OpenAPI shell", async () => {
    const documentation = await request(app).get("/api/v1/docs").expect(200);
    const openapi = await request(app).get("/api/v1/docs/openapi.json").expect(200);

    assert.equal(documentation.body.data.format, "OpenAPI 3.1");
    assert.equal(documentation.body.data.interactiveUi, "deferred");
    assert.equal(openapi.body.openapi, "3.1.0");
    assert.equal(openapi.body.info.version, "1.0.0");
    assert.ok(openapi.body.paths["/"]);
  });

  it("exposes the password-login validation boundary under API v1", async () => {
    const response = await request(app).post("/api/v1/auth/login").send({}).expect(400);

    assert.equal(response.body.success, false);
    assert.equal(response.body.error.code, "VALIDATION_ERROR");
  });

  it("rejects refresh and logout requests without a valid CSRF proof", async () => {
    const refreshResponse = await request(app).post("/api/v1/auth/refresh").expect(403);
    const logoutResponse = await request(app).post("/api/v1/auth/logout").expect(403);

    assert.equal(refreshResponse.body.error.code, "CSRF_VALIDATION_FAILED");
    assert.equal(logoutResponse.body.error.code, "CSRF_VALIDATION_FAILED");
  });

  it("returns the standard 404 envelope", async () => {
    const response = await request(app).get("/missing-route").expect(404);

    assert.equal(response.body.success, false);
    assert.equal(response.body.error.code, "ROUTE_NOT_FOUND");
  });

  it("rejects a browser origin outside the allowlist", async () => {
    const response = await request(app)
      .get("/")
      .set("Origin", "https://denied.example.com")
      .expect(403);

    assert.equal(response.body.success, false);
    assert.equal(response.body.error.code, "CORS_ORIGIN_DENIED");
  });
});
