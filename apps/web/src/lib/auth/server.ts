import { createHash } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import type { AuthSessionResponse, AuthUser } from "./types";

export const ACCESS_TOKEN_COOKIE = "sb_access_token";
export const REFRESH_TOKEN_COOKIE = "sb_refresh_token";

const DEFAULT_ACCESS_MAX_AGE_SECONDS = 15 * 60;
const DEFAULT_REFRESH_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;

interface BackendTokens {
  accessToken: string;
  refreshToken: string;
  tokenType: "Bearer";
  accessTokenExpiresInSeconds: number;
}

interface BackendAuthResponse {
  user: AuthUser;
  tokens: BackendTokens;
}

interface BackendErrorPayload {
  message?: string | string[];
  error?: string;
  statusCode?: number;
}

export function getApiBaseUrl(): string {
  const raw =
    process.env.API_INTERNAL_URL ??
    process.env.NEXT_PUBLIC_API_URL ??
    "http://localhost:3001";
  return raw.replace(/\/+$/, "");
}

export async function backendFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const url = `${getApiBaseUrl()}${path}`;
  const headers = new Headers(init.headers);
  if (init.body && !(init.body instanceof FormData) && !headers.has("content-type")) {
    headers.set("content-type", "application/json");
  }
  return fetch(url, { ...init, headers, cache: "no-store" });
}

export function backendUnavailableResponse(): NextResponse<{ message: string; error: string; statusCode: number }> {
  return NextResponse.json(
    {
      message: "Authentication service is temporarily unavailable. Please try again.",
      error: "Bad Gateway",
      statusCode: 502,
    },
    { status: 502 },
  );
}

export async function readBackendJson<T>(response: Response): Promise<T | null> {
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) {
    return null;
  }
  try {
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

export function normalizeErrorMessage(payload: BackendErrorPayload | null, fallback: string): string {
  const message = payload?.message;
  if (Array.isArray(message)) {
    const joined = message.filter((part): part is string => typeof part === "string").join(", ");
    return joined || fallback;
  }
  if (typeof message === "string" && message.trim().length > 0) {
    return message;
  }
  return fallback;
}

export function errorResponse(
  response: Response,
  payload: BackendErrorPayload | null,
  fallback: string,
): NextResponse<{ message: string; error: string; statusCode: number }> {
  return NextResponse.json(
    {
      message: normalizeErrorMessage(payload, fallback),
      error: payload?.error ?? "Request failed",
      statusCode: payload?.statusCode ?? response.status,
    },
    { status: response.status },
  );
}

function cookieOptions(maxAgeSeconds: number) {
  return {
    httpOnly: true as const,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/" as const,
    maxAge: maxAgeSeconds,
  };
}

export function setAuthCookies(response: NextResponse, tokens: BackendTokens): void {
  response.cookies.set(ACCESS_TOKEN_COOKIE, tokens.accessToken, cookieOptions(tokens.accessTokenExpiresInSeconds || DEFAULT_ACCESS_MAX_AGE_SECONDS));
  response.cookies.set(REFRESH_TOKEN_COOKIE, tokens.refreshToken, cookieOptions(DEFAULT_REFRESH_MAX_AGE_SECONDS));
}

export function clearAuthCookies(response: NextResponse): void {
  response.cookies.set(ACCESS_TOKEN_COOKIE, "", { ...cookieOptions(0), maxAge: 0 });
  response.cookies.set(REFRESH_TOKEN_COOKIE, "", { ...cookieOptions(0), maxAge: 0 });
}

export function toSessionResponse(user: AuthUser): AuthSessionResponse {
  return { user };
}

export function parseBackendAuthResponse(value: unknown): BackendAuthResponse | null {
  if (!value || typeof value !== "object") {
    return null;
  }
  const record = value as Record<string, unknown>;
  const user = record.user;
  const tokens = record.tokens;
  if (!user || typeof user !== "object" || !tokens || typeof tokens !== "object") {
    return null;
  }
  const t = tokens as Record<string, unknown>;
  if (
    typeof t.accessToken !== "string" ||
    typeof t.refreshToken !== "string" ||
    typeof t.accessTokenExpiresInSeconds !== "number"
  ) {
    return null;
  }
  return {
    user: user as AuthUser,
    tokens: {
      accessToken: t.accessToken,
      refreshToken: t.refreshToken,
      tokenType: "Bearer",
      accessTokenExpiresInSeconds: t.accessTokenExpiresInSeconds,
    },
  };
}

export function parseBackendTokensResponse(value: unknown): BackendTokens | null {
  if (!value || typeof value !== "object") {
    return null;
  }
  const t = value as Record<string, unknown>;
  if (
    typeof t.accessToken !== "string" ||
    typeof t.refreshToken !== "string" ||
    typeof t.accessTokenExpiresInSeconds !== "number"
  ) {
    return null;
  }
  return {
    accessToken: t.accessToken,
    refreshToken: t.refreshToken,
    tokenType: "Bearer",
    accessTokenExpiresInSeconds: t.accessTokenExpiresInSeconds,
  };
}

export function isAuthUser(value: unknown): value is AuthUser {
  if (!value || typeof value !== "object") {
    return false;
  }
  const r = value as Record<string, unknown>;
  return (
    typeof r.id === "string" &&
    typeof r.email === "string" &&
    (typeof r.name === "string" || r.name === null) &&
    typeof r.role === "string" &&
    typeof r.createdAt === "string" &&
    typeof r.updatedAt === "string"
  );
}

const refreshInFlight = new Map<string, Promise<{ response: Response; payload: unknown }>>();

export async function authorizedBackendFetch(path: string, init: RequestInit = {}): Promise<{ response: Response; refreshedTokens?: BackendTokens }> {
  const cookieStore = await cookies();
  const accessToken = cookieStore.get(ACCESS_TOKEN_COOKIE)?.value;
  const refreshToken = cookieStore.get(REFRESH_TOKEN_COOKIE)?.value;

  const doFetch = async (token: string): Promise<Response> => {
    const headers = new Headers(init.headers);
    headers.set("authorization", "Bearer " + token);
    return backendFetch(path, { ...init, headers });
  };

  if (accessToken) {
    const response = await doFetch(accessToken);
    if (response.status !== 401) {
      return { response };
    }
  }

  if (!refreshToken) {
    return { response: new Response(JSON.stringify({ message: "Not authenticated", error: "Unauthorized", statusCode: 401 }), { status: 401, headers: { "content-type": "application/json" } }) };
  }

  // Single-flight per refresh token: concurrent BFF calls in this server
  // instance share one refresh attempt instead of racing rotation. Backend
  // grace (AUTH-01) covers cross-instance/tab races. One network retry
  // absorbs transient backend failures without clearing the session (502
  // below is not treated as a definitive 401 by route handlers).
  const flightKey = createHash("sha256").update(refreshToken).digest("hex");
  let pending = refreshInFlight.get(flightKey);
  if (!pending) {
    pending = (async () => {
      const attempt = async () => {
        const response = await backendFetch("/api/auth/refresh", {
          method: "POST",
          body: JSON.stringify({ refreshToken }),
        });
        const payload = await readBackendJson<unknown>(response);
        return { response, payload };
      };
      try {
        return await attempt();
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 250));
        return attempt();
      }
    })();
    refreshInFlight.set(flightKey, pending);
    pending.then(
      () => refreshInFlight.delete(flightKey),
      () => refreshInFlight.delete(flightKey),
    );
  }

  let refreshResponse: Response;
  let refreshPayload: unknown;
  try {
    ({ response: refreshResponse, payload: refreshPayload } = await pending);
  } catch {
    return { response: new Response(JSON.stringify({ message: "Authentication service unavailable", error: "Bad Gateway", statusCode: 502 }), { status: 502, headers: { "content-type": "application/json" } }) };
  }
  if (!refreshResponse.ok) {
    const payload = (refreshPayload && typeof refreshPayload === "object")
      ? (refreshPayload as BackendErrorPayload)
      : null;
    return {
      response: new Response(
        JSON.stringify({
          message: normalizeErrorMessage(payload, "Authentication failed"),
          error: payload?.error ?? "Unauthorized",
          statusCode: payload?.statusCode ?? refreshResponse.status,
        }),
        { status: refreshResponse.status, headers: { "content-type": "application/json" } },
      ),
    };
  }
  const tokens = parseBackendTokensResponse(refreshPayload);
  if (!tokens) {
    return { response: new Response(JSON.stringify({ message: "Unexpected authentication response", error: "Bad Gateway", statusCode: 502 }), { status: 502, headers: { "content-type": "application/json" } }) };
  }

  const response = await doFetch(tokens.accessToken);
  return { response, refreshedTokens: tokens };
}

export function withMaybeRefreshedCookies(response: NextResponse, refreshedTokens?: BackendTokens): NextResponse {
  if (refreshedTokens) {
    setAuthCookies(response, refreshedTokens);
  }
  return response;
}
