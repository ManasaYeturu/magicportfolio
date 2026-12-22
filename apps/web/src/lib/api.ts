import type { CsrfTokenResponse } from "@magicportfolio/contracts";

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fieldErrors?: Record<string, string[]>;

  constructor(
    status: number,
    code: string,
    message: string,
    fieldErrors?: Record<string, string[]>
  ) {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
    this.code = code;
    this.fieldErrors = fieldErrors;
  }
}

let cachedCsrfToken: string | null = null;

export function clearCachedCsrfToken(): void {
  cachedCsrfToken = null;
}

async function fetchCsrfToken(): Promise<string> {
  const response = await fetch("/api/v1/security/csrf", {
    method: "GET",
    credentials: "include",
  });
  if (!response.ok) {
    throw new ApiClientError(
      response.status,
      "CSRF_FETCH_FAILED",
      "Unable to initialize security token."
    );
  }
  const data = (await response.json()) as CsrfTokenResponse;
  cachedCsrfToken = data.csrfToken;
  return cachedCsrfToken;
}

async function getCsrfToken(): Promise<string> {
  if (cachedCsrfToken) {
    return cachedCsrfToken;
  }
  return fetchCsrfToken();
}

export interface ApiRequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
}

export async function apiRequest<T>(
  path: string,
  options: ApiRequestOptions = {}
): Promise<T> {
  const method = options.method ?? "GET";
  const isMutating = method !== "GET";

  const execute = async (csrfToken?: string): Promise<Response> => {
    const headers: Record<string, string> = {};
    const isFormData =
      typeof FormData !== "undefined" && options.body instanceof FormData;
    if (options.body !== undefined && !isFormData) {
      headers["Content-Type"] = "application/json";
    }
    if (csrfToken) {
      headers["X-CSRF-Token"] = csrfToken;
    }

    return fetch(path, {
      method,
      credentials: "include",
      headers,
      body:
        options.body === undefined
          ? undefined
          : isFormData
          ? (options.body as FormData)
          : JSON.stringify(options.body),
    });
  };

  let response = await execute(isMutating ? await getCsrfToken() : undefined);

  if (isMutating && response.status === 403) {
    const cloned = response.clone();
    try {
      const errBody = (await cloned.json()) as {
        error?: { code?: string };
      };
      if (errBody.error?.code === "CSRF_TOKEN_INVALID") {
        const freshToken = await fetchCsrfToken();
        response = await execute(freshToken);
      }
    } catch {
      // Ignore parse error; fall through to standard error handling
    }
  }

  if (!response.ok) {
    let code = "REQUEST_FAILED";
    let message = `Request failed with status ${response.status}.`;
    let fieldErrors: Record<string, string[]> | undefined;

    try {
      const payload = (await response.json()) as {
        error?: {
          code?: string;
          message?: string;
          details?: { fieldErrors?: Record<string, string[]> };
        };
      };
      if (payload.error?.code) code = payload.error.code;
      if (payload.error?.message) message = payload.error.message;
      if (payload.error?.details?.fieldErrors) {
        fieldErrors = payload.error.details.fieldErrors;
      }
    } catch {
      // Non-JSON error response
    }

    throw new ApiClientError(response.status, code, message, fieldErrors);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}
