import { afterEach, describe, expect, it, vi } from "vitest";
import { apiClient, setAccessTokenProvider } from "./api-client";

const successResponse = () =>
  new Response(JSON.stringify({ success: true, message: "OK", data: null }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });

describe("api client authentication", () => {
  afterEach(() => {
    setAccessTokenProvider(null);
    vi.unstubAllGlobals();
  });

  it("adds the current in-memory access token to authenticated API calls", async () => {
    const fetchMock = vi.fn().mockResolvedValue(successResponse());
    vi.stubGlobal("fetch", fetchMock);
    setAccessTokenProvider(() => "access-token");

    await apiClient.get("/branches");

    const requestInit = fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect(new Headers(requestInit.headers).get("authorization")).toBe("Bearer access-token");
  });

  it("does not overwrite an explicitly provided authorization header", async () => {
    const fetchMock = vi.fn().mockResolvedValue(successResponse());
    vi.stubGlobal("fetch", fetchMock);
    setAccessTokenProvider(() => "session-token");

    await apiClient.get("/branches", { headers: { authorization: "Bearer explicit-token" } });

    const requestInit = fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect(new Headers(requestInit.headers).get("authorization")).toBe("Bearer explicit-token");
  });
});
