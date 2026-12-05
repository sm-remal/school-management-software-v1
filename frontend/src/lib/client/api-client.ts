import { ApiError } from "@/lib/shared/api-error";
import type { ApiFailure, ApiSuccess } from "@/lib/shared/api-contract";

type JsonRequestInit = Omit<RequestInit, "body" | "method"> &
  Readonly<{
    method?: "DELETE" | "GET" | "PATCH" | "POST" | "PUT";
    body?: unknown;
  }>;

type AccessTokenProvider = () => string | null;

// const defaultApiBaseUrl = "http://localhost:5000/api/v1";
const defaultApiBaseUrl = "https://school-management-software-v1-9856.vercel.app";
let accessTokenProvider: AccessTokenProvider | null = null;

const setAccessTokenProvider = (provider: AccessTokenProvider | null): void => {
  accessTokenProvider = provider;
};

const getApiBaseUrl = (): string => {
  const configuredBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL?.trim() || defaultApiBaseUrl;
  return configuredBaseUrl.replace(/\/+$/, "");
};

const toApiUrl = (path: string): string => {
  if (!path.startsWith("/")) {
    throw new TypeError("API paths must start with '/'");
  }

  return `${getApiBaseUrl()}${path}`;
};

const isApiFailure = (value: unknown): value is ApiFailure =>
  typeof value === "object" &&
  value !== null &&
  "success" in value &&
  value.success === false &&
  "message" in value &&
  typeof value.message === "string" &&
  "error" in value &&
  typeof value.error === "object" &&
  value.error !== null &&
  "code" in value.error &&
  typeof value.error.code === "string";

const isApiSuccess = <TData>(value: unknown): value is ApiSuccess<TData> =>
  typeof value === "object" &&
  value !== null &&
  "success" in value &&
  value.success === true &&
  "message" in value &&
  typeof value.message === "string" &&
  "data" in value;

const parseResponsePayload = async (response: Response): Promise<unknown> => {
  const contentType = response.headers.get("content-type") ?? "";

  if (!contentType.includes("application/json")) {
    return undefined;
  }

  try {
    return await response.json();
  } catch {
    return undefined;
  }
};

const toApiError = (response: Response, payload: unknown): ApiError => {
  if (isApiFailure(payload)) {
    return new ApiError(payload.message, {
      status: response.status,
      code: payload.error.code,
      ...(payload.requestId === undefined ? {} : { requestId: payload.requestId }),
      ...(payload.error.details === undefined ? {} : { details: payload.error.details }),
    });
  }

  return new ApiError("The API returned an unexpected response", {
    status: response.status,
    code: `HTTP_${response.status}`,
    ...(response.headers.get("x-request-id") === null
      ? {}
      : { requestId: response.headers.get("x-request-id") ?? undefined }),
  });
};

const request = async <TData>(path: string, init: JsonRequestInit = {}): Promise<ApiSuccess<TData>> => {
  const headers = new Headers(init.headers);
  headers.set("accept", "application/json");

  const accessToken = accessTokenProvider?.();
  if (accessToken && !headers.has("authorization")) {
    headers.set("authorization", `Bearer ${accessToken}`);
  }

  if (init.body !== undefined) {
    headers.set("content-type", "application/json");
  }

  let response: Response;

  try {
    response = await fetch(toApiUrl(path), {
      ...init,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      credentials: init.credentials ?? "include",
      headers,
    });
  } catch (cause) {
    throw new ApiError("The API could not be reached", {
      status: 0,
      code: "NETWORK_ERROR",
      cause,
    });
  }

  const payload = await parseResponsePayload(response);

  if (!response.ok || !isApiSuccess<TData>(payload)) {
    throw toApiError(response, payload);
  }

  return payload;
};

const authorizedHeaders = (init: Readonly<{ headers?: HeadersInit }>): Headers => {
  const headers = new Headers(init.headers);
  const accessToken = accessTokenProvider?.();
  if (accessToken && !headers.has("authorization")) {
    headers.set("authorization", `Bearer ${accessToken}`);
  }
  return headers;
};

const send = async (path: string, init: RequestInit): Promise<Response> => {
  try {
    return await fetch(toApiUrl(path), { ...init, credentials: init.credentials ?? "include" });
  } catch (cause) {
    throw new ApiError("The API could not be reached", { status: 0, code: "NETWORK_ERROR", cause });
  }
};

// Multipart upload. The browser sets the multipart content type and boundary,
// so no content-type header is added here.
const upload = async <TData>(
  path: string,
  form: FormData,
  init: Readonly<{ method?: "POST" | "PUT"; headers?: HeadersInit }> = {},
): Promise<ApiSuccess<TData>> => {
  const headers = authorizedHeaders(init);
  headers.set("accept", "application/json");
  const response = await send(path, { method: init.method ?? "POST", body: form, headers });
  const payload = await parseResponsePayload(response);
  if (!response.ok || !isApiSuccess<TData>(payload)) {
    throw toApiError(response, payload);
  }
  return payload;
};

// Binary download (for example an image) from an authenticated endpoint.
// <img src> cannot send the bearer token, so callers fetch a Blob instead.
const getBlob = async (path: string, init: Readonly<{ headers?: HeadersInit }> = {}): Promise<Blob> => {
  const response = await send(path, { method: "GET", headers: authorizedHeaders(init) });
  if (!response.ok) {
    throw toApiError(response, await parseResponsePayload(response));
  }
  return response.blob();
};

const apiClient = Object.freeze({
  upload,
  getBlob,
  get: <TData>(path: string, init: Omit<JsonRequestInit, "body" | "method"> = {}) =>
    request<TData>(path, { ...init, method: "GET" }),
  post: <TData, TBody>(path: string, body: TBody, init: Omit<JsonRequestInit, "body" | "method"> = {}) =>
    request<TData>(path, { ...init, method: "POST", body }),
  put: <TData, TBody>(path: string, body: TBody, init: Omit<JsonRequestInit, "body" | "method"> = {}) =>
    request<TData>(path, { ...init, method: "PUT", body }),
  patch: <TData, TBody>(path: string, body: TBody, init: Omit<JsonRequestInit, "body" | "method"> = {}) =>
    request<TData>(path, { ...init, method: "PATCH", body }),
  delete: <TData>(path: string, init: Omit<JsonRequestInit, "body" | "method"> = {}) =>
    request<TData>(path, { ...init, method: "DELETE" }),
});

export { apiClient, getApiBaseUrl, isApiFailure, isApiSuccess, request, setAccessTokenProvider, toApiUrl };
export type { AccessTokenProvider, JsonRequestInit };
