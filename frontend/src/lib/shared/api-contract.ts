type ApiMeta = Readonly<Record<string, unknown>>;

type ApiSuccess<TData> = Readonly<{
  success: true;
  message: string;
  requestId?: string;
  data: TData;
  meta?: ApiMeta;
}>;

type ApiFailure = Readonly<{
  success: false;
  message: string;
  requestId?: string;
  error: Readonly<{
    code: string;
    details?: unknown;
  }>;
}>;

type ApiEnvelope<TData> = ApiSuccess<TData> | ApiFailure;

export type { ApiEnvelope, ApiFailure, ApiMeta, ApiSuccess };
