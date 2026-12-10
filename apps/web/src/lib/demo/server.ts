import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { parseBackendTokensResponse, readBackendJson } from "@/lib/auth/server";

/**
 * Isolated demo session boundary (same-domain Stripe test mode).
 *
 * The main website serves /demo pages, but every demo API call is proxied
 * server-side to the DEDICATED test backend (DEMO_API_URL — the isolated
 * staging API + test database + Stripe test credentials). Demo tokens live in
 * separate cookies (sb_demo_*) and are ONLY ever sent to the test backend.
 * Production cookies/tokens are never read or forwarded here, and the normal
 * app BFF never sees demo tokens. If DEMO_API_URL is unset on a deployment,
 * the demo fails closed with 503 instead of falling back to the production API.
 */
export const DEMO_ACCESS_TOKEN_COOKIE = "sb_demo_access_token";
export const DEMO_REFRESH_TOKEN_COOKIE = "sb_demo_refresh_token";

const DEFAULT_ACCESS_MAX_AGE_SECONDS = 15 * 60;
const DEFAULT_REFRESH_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;

export interface DemoBackendTokens {
  accessToken: string;
  refreshToken: string;
  tokenType: "Bearer";
  accessTokenExpiresInSeconds: number;
}

export function getDemoApiBaseUrl(): string {
  return (process.env.DEMO_API_URL ?? "").replace(/\/+$/, "");
}

export function isDemoConfigured(): boolean {
  return getDemoApiBaseUrl().length > 0;
}

export function demoUnavailableResponse(): NextResponse<{ message: string; error: string; statusCode: number }> {
  return NextResponse.json(
    { message: "Demo backend is not configured on this deployment.", error: "Service Unavailable", statusCode: 503 },
    { status: 503 },
  );
}

export async function demoBackendFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const base = getDemoApiBaseUrl();
  if (!base) throw new Error("DEMO_API_URL is not configured");
  const headers = new Headers(init.headers);
  if (init.body && !headers.has("content-type")) headers.set("content-type", "application/json");
  return fetch(`${base}${path}`, { ...init, headers, cache: "no-store" });
}

function demoCookieOptions(maxAgeSeconds: number) {
  return {
    httpOnly: true as const,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/" as const,
    maxAge: maxAgeSeconds,
  };
}

export function setDemoAuthCookies(response: NextResponse, tokens: DemoBackendTokens): void {
  response.cookies.set(DEMO_ACCESS_TOKEN_COOKIE, tokens.accessToken, demoCookieOptions(tokens.accessTokenExpiresInSeconds || DEFAULT_ACCESS_MAX_AGE_SECONDS));
  response.cookies.set(DEMO_REFRESH_TOKEN_COOKIE, tokens.refreshToken, demoCookieOptions(DEFAULT_REFRESH_MAX_AGE_SECONDS));
}

export function clearDemoAuthCookies(response: NextResponse): void {
  response.cookies.set(DEMO_ACCESS_TOKEN_COOKIE, "", { ...demoCookieOptions(0), maxAge: 0 });
  response.cookies.set(DEMO_REFRESH_TOKEN_COOKIE, "", { ...demoCookieOptions(0), maxAge: 0 });
}

export function withMaybeRefreshedDemoCookies(response: NextResponse, refreshedTokens?: DemoBackendTokens): NextResponse {
  if (refreshedTokens) setDemoAuthCookies(response, refreshedTokens);
  return response;
}

export async function authorizedDemoBackendFetch(path: string, init: RequestInit = {}): Promise<{ response: Response; refreshedTokens?: DemoBackendTokens }> {
  const cookieStore = await cookies();
  const accessToken = cookieStore.get(DEMO_ACCESS_TOKEN_COOKIE)?.value;
  const refreshToken = cookieStore.get(DEMO_REFRESH_TOKEN_COOKIE)?.value;

  const doFetch = async (token: string): Promise<Response> => {
    const headers = new Headers(init.headers);
    headers.set("authorization", "Bearer " + token);
    return demoBackendFetch(path, { ...init, headers });
  };

  if (accessToken) {
    const response = await doFetch(accessToken);
    if (response.status !== 401) return { response };
  }

  if (!refreshToken) {
    return { response: new Response(JSON.stringify({ message: "Not authenticated", error: "Unauthorized", statusCode: 401 }), { status: 401, headers: { "content-type": "application/json" } }) };
  }

  const refreshResponse = await demoBackendFetch("/api/auth/refresh", {
    method: "POST",
    body: JSON.stringify({ refreshToken }),
  });
  const refreshPayload = await readBackendJson<unknown>(refreshResponse);
  if (!refreshResponse.ok) {
    const payload = refreshPayload && typeof refreshPayload === "object" ? (refreshPayload as { message?: string | string[]; error?: string; statusCode?: number }) : null;
    const message = Array.isArray(payload?.message) ? payload.message.join(", ") : payload?.message ?? "Demo authentication failed";
    return {
      response: new Response(
        JSON.stringify({ message, error: payload?.error ?? "Unauthorized", statusCode: payload?.statusCode ?? refreshResponse.status }),
        { status: refreshResponse.status, headers: { "content-type": "application/json" } },
      ),
    };
  }
  const tokens = parseBackendTokensResponse(refreshPayload) as DemoBackendTokens | null;
  if (!tokens) {
    return { response: new Response(JSON.stringify({ message: "Unexpected authentication response", error: "Bad Gateway", statusCode: 502 }), { status: 502, headers: { "content-type": "application/json" } }) };
  }

  const response = await doFetch(tokens.accessToken);
  return { response, refreshedTokens: tokens };
}

/** Demo return origin for Stripe Checkout: explicit deployment env wins;
 *  otherwise the origin this deployment is actually served from. The test API
 *  allowlist-validates the final value (PAYMENT_RETURN_BASE_ALLOWLIST). */
export function resolveDemoReturnBaseUrl(request: Request): string | null {
  const configured = (process.env.DEMO_FRONTEND_URL ?? "").trim().replace(/\/+$/, "");
  if (configured) return configured;
  const host = request.headers.get("host");
  if (!host) return null;
  const proto = request.headers.get("x-forwarded-proto") ?? "https";
  return `${proto}://${host}`;
}
