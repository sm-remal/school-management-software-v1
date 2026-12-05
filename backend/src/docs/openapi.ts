const openApiDocument = Object.freeze({
  openapi: "3.1.0",
  info: {
    title: "School Management System ERP API",
    version: "1.0.0",
    description:
      "Version 1 REST API for the School Management System Education Family ERP. Domain endpoints are added module by module.",
  },
  servers: [{ url: "/api/v1", description: "Version 1 API" }],
  paths: {
    "/auth/login": {
      post: {
        operationId: "loginWithPassword",
        summary: "Verify account credentials",
        description: "Verifies a password and begins a refresh-token session.",
        tags: ["Authentication"],
        responses: {
          "200": { description: "Credentials verified" },
          "400": { description: "Invalid request body" },
          "401": { description: "Invalid credentials or unavailable account" },
          "429": { description: "Too many login attempts" },
        },
      },
    },
    "/auth/refresh": {
      post: {
        operationId: "refreshSession",
        summary: "Rotate a refresh-token session",
        tags: ["Authentication"],
        responses: {
          "200": { description: "Session refreshed" },
          "401": { description: "Session is invalid or expired" },
          "403": { description: "CSRF validation failed" },
        },
      },
    },
    "/auth/session": {
      get: {
        operationId: "restoreSession",
        summary: "Restore an existing browser session",
        description:
          "Validates the HTTP-only refresh-session cookie and returns a new short-lived access token with current authorization context. The refresh token is not rotated.",
        tags: ["Authentication"],
        responses: {
          "200": { description: "Session restored" },
          "401": { description: "Session is invalid or expired" },
          "429": { description: "Too many session requests" },
        },
      },
    },
    "/auth/logout": {
      post: {
        operationId: "logoutSession",
        summary: "Revoke the current refresh-token session",
        tags: ["Authentication"],
        responses: {
          "200": { description: "Session ended" },
          "403": { description: "CSRF validation failed" },
        },
      },
    },
    "/branches": {
      get: {
        operationId: "listBranches",
        summary: "List branches within the authorized branch scope",
        tags: ["Branches"],
        responses: {
          "200": { description: "Authorized branches retrieved" },
          "401": { description: "Authentication required" },
          "403": { description: "Permission denied" },
        },
      },
      post: {
        operationId: "createBranch",
        summary: "Create a new non-head-office branch",
        description:
          "Requires a global branches.create role grant. Branch codes are immutable after creation.",
        tags: ["Branches"],
        responses: {
          "201": { description: "Branch created" },
          "400": { description: "Invalid request body" },
          "403": { description: "Global branch scope or permission required" },
          "409": { description: "Duplicate branch code or unavailable organization context" },
        },
      },
    },
    "/branches/{branchId}": {
      get: {
        operationId: "getBranch",
        summary: "Get a branch within the authorized branch scope",
        tags: ["Branches"],
        responses: {
          "200": { description: "Branch retrieved" },
          "403": { description: "Requested branch is outside the authorized scope" },
          "404": { description: "Branch not found" },
        },
      },
      patch: {
        operationId: "updateBranch",
        summary: "Update branch contact details",
        description:
          "Requires a global branches.update role grant. Organization, code, and head-office designation are not mutable through this endpoint.",
        tags: ["Branches"],
        responses: {
          "200": { description: "Branch updated" },
          "400": { description: "Invalid request body" },
          "403": { description: "Global branch scope or permission required" },
          "404": { description: "Branch not found" },
        },
      },
    },
    "/branches/{branchId}/activate": {
      post: {
        operationId: "activateBranch",
        summary: "Activate an inactive branch",
        tags: ["Branches"],
        responses: {
          "200": { description: "Branch activated" },
          "403": { description: "Global branches.update scope required" },
          "404": { description: "Branch not found" },
        },
      },
    },
    "/branches/{branchId}/deactivate": {
      post: {
        operationId: "deactivateBranch",
        summary: "Deactivate an active branch",
        tags: ["Branches"],
        responses: {
          "200": { description: "Branch deactivated" },
          "403": { description: "Global branches.deactivate scope required" },
          "404": { description: "Branch not found" },
        },
      },
    },
    "/": {
      get: {
        operationId: "getApiV1Index",
        summary: "Get API version metadata",
        tags: ["System"],
        responses: {
          "200": {
            description: "The versioned API is available",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ApiIndexResponse" },
              },
            },
          },
        },
      },
    },
  },
  components: {
    schemas: {
      ApiIndexResponse: {
        type: "object",
        required: ["success", "message", "data", "requestId"],
        properties: {
          success: { type: "boolean", const: true },
          message: { type: "string" },
          data: {
            type: "object",
            required: ["version", "status", "documentation"],
            properties: {
              version: { type: "string", const: "v1" },
              status: { type: "string", const: "available" },
              documentation: {
                type: "object",
                required: ["index", "openapi"],
                properties: {
                  index: { type: "string", const: "/api/v1/docs" },
                  openapi: { type: "string", const: "/api/v1/docs/openapi.json" },
                },
              },
            },
          },
          requestId: { type: "string" },
        },
      },
    },
  },
} as const);

export { openApiDocument };
