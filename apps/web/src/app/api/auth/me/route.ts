import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  authorizedBackendFetch,
  ACCESS_TOKEN_COOKIE,
  REFRESH_TOKEN_COOKIE,
  backendFetch,
  backendUnavailableResponse,
  clearAuthCookies,
  errorResponse,
  isAuthUser,
  parseBackendTokensResponse,
  readBackendJson,
  setAuthCookies,
  toSessionResponse,
  withMaybeRefreshedCookies,
} from "@/lib/auth/server";
import type { AuthSessionResponse } from "@/lib/auth/types";

export async function GET(): Promise<NextResponse<AuthSessionResponse | { message: string; error: string; statusCode: number }>> {
  try {
  const cookieStore = await cookies();
  const accessToken = cookieStore.get(ACCESS_TOKEN_COOKIE)?.value;
  const refreshToken = cookieStore.get(REFRESH_TOKEN_COOKIE)?.value;

  if (!accessToken && !refreshToken) {
    const response = NextResponse.json({ message: "Not authenticated", error: "Unauthorized", statusCode: 401 }, { status: 401 });
    clearAuthCookies(response);
    return response;
  }

  if (accessToken) {
    const meResponse = await backendFetch("/api/auth/me", {
      method: "GET",
      headers: { authorization: `Bearer ${accessToken}` },
    });

    if (meResponse.ok) {
      const mePayload = await readBackendJson<unknown>(meResponse);
      if (isAuthUser(mePayload)) {
        return NextResponse.json(toSessionResponse(mePayload), { status: 200 });
      }
    }

    // Only attempt refresh on auth failures; other errors propagate.
    if (meResponse.status !== 401) {
      const payload = await readBackendJson<{ message?: string | string[]; error?: string; statusCode?: number }>(meResponse);
      return NextResponse.json(
        {
          message: Array.isArray(payload?.message) ? payload?.message.join(", ") : payload?.message ?? "Failed to load session",
          error: payload?.error ?? "Request failed",
          statusCode: payload?.statusCode ?? meResponse.status,
        },
        { status: meResponse.status },
      );
    }
  }

  if (!refreshToken) {
    const response = NextResponse.json({ message: "Not authenticated", error: "Unauthorized", statusCode: 401 }, { status: 401 });
    clearAuthCookies(response);
    return response;
  }

  const refreshResponse = await backendFetch("/api/auth/refresh", {
    method: "POST",
    body: JSON.stringify({ refreshToken }),
  });
  const refreshPayload = await readBackendJson<unknown>(refreshResponse);
  if (!refreshResponse.ok) {
    const response = NextResponse.json({ message: "Session expired", error: "Unauthorized", statusCode: 401 }, { status: 401 });
    clearAuthCookies(response);
    return response;
  }

  const newTokens = parseBackendTokensResponse(refreshPayload);
  if (!newTokens) {
    const response = NextResponse.json({ message: "Unexpected authentication response", error: "Bad Gateway", statusCode: 502 }, { status: 502 });
    clearAuthCookies(response);
    return response;
  }

  const meResponse = await backendFetch("/api/auth/me", {
    method: "GET",
    headers: { authorization: `Bearer ${newTokens.accessToken}` },
  });
  const mePayload = await readBackendJson<unknown>(meResponse);
  if (!meResponse.ok || !isAuthUser(mePayload)) {
    const response = NextResponse.json({ message: "Session expired", error: "Unauthorized", statusCode: 401 }, { status: 401 });
    clearAuthCookies(response);
    return response;
  }

  const response = NextResponse.json(toSessionResponse(mePayload), { status: 200 });
  setAuthCookies(response, newTokens);
  return response;
  } catch {
    const response = backendUnavailableResponse();
    clearAuthCookies(response);
    return response;
  }
}

export async function PATCH(request: Request): Promise<NextResponse> {
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ message: "Invalid JSON body", error: "Bad Request", statusCode: 400 }, { status: 400 }); }
  const { response, refreshedTokens } = await authorizedBackendFetch("/api/auth/me", { method: "PATCH", body: JSON.stringify(body) });
  const payload = await readBackendJson<unknown>(response);
  if (!response.ok) {
    const err = errorResponse(response, payload as { message?: string | string[]; error?: string; statusCode?: number } | null, "Failed to update profile");
    if (response.status === 401) clearAuthCookies(err);
    return withMaybeRefreshedCookies(err, refreshedTokens);
  }
  return withMaybeRefreshedCookies(NextResponse.json(toSessionResponse(payload as never)), refreshedTokens);
}
