import type { ApiErrorPayload } from "@/lib/auth/types";

export class ApiClientError extends Error {
  public readonly statusCode: number;
  public readonly error: string;

  public constructor(message: string, statusCode: number, error = "Request failed") {
    super(message);
    this.name = "ApiClientError";
    this.statusCode = statusCode;
    this.error = error;
  }
}

function getErrorMessage(payload: unknown, fallback: string): string {
  if (!payload || typeof payload !== "object") {
    return fallback;
  }
  const maybe = payload as ApiErrorPayload;
  if (Array.isArray(maybe.message)) {
    const joined = maybe.message.filter((m): m is string => typeof m === "string").join(", ");
    return joined || fallback;
  }
  if (typeof maybe.message === "string" && maybe.message.trim().length > 0) {
    return maybe.message;
  }
  return fallback;
}

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has("content-type")) {
    headers.set("content-type", "application/json");
  }

  const response = await fetch(path, {
    ...init,
    headers,
    credentials: "same-origin",
    cache: "no-store",
  });

  const contentType = response.headers.get("content-type") ?? "";
  const isJson = contentType.includes("application/json");
  const payload: unknown = isJson ? await response.json() : null;

  if (!response.ok) {
    const message = getErrorMessage(payload, response.statusText || "Request failed");
    const error =
      payload && typeof payload === "object" && typeof (payload as ApiErrorPayload).error === "string"
        ? ((payload as ApiErrorPayload).error as string)
        : "Request failed";
    throw new ApiClientError(message, response.status, error);
  }

  return payload as T;
}
