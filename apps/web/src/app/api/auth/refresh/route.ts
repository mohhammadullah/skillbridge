import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  ACCESS_TOKEN_COOKIE,
  REFRESH_TOKEN_COOKIE,
  backendFetch,
  backendUnavailableResponse,
  clearAuthCookies,
  parseBackendTokensResponse,
  readBackendJson,
  setAuthCookies,
} from "@/lib/auth/server";
import { checkRateLimit, rateLimitResponse } from "@/lib/rate-limit";

export async function POST(request: Request): Promise<NextResponse<{ ok: true } | { message: string; error: string; statusCode: number }>> {
  const rl = checkRateLimit(request, { key: "auth-refresh", limit: 30, windowMs: 10 * 60 * 1000 });
  if (!rl.allowed) return rateLimitResponse(rl.resetAt) as NextResponse<{ ok: true } | { message: string; error: string; statusCode: number }>;
  const cookieStore = await cookies();
  const refreshToken = cookieStore.get(REFRESH_TOKEN_COOKIE)?.value;

  if (!refreshToken) {
    const response = NextResponse.json({ message: "Not authenticated", error: "Unauthorized", statusCode: 401 }, { status: 401 });
    clearAuthCookies(response);
    return response;
  }

  let backendResponse: Response;
  try {
    backendResponse = await backendFetch("/api/auth/refresh", {
      method: "POST",
      body: JSON.stringify({ refreshToken }),
    });
  } catch {
    const response = backendUnavailableResponse();
    clearAuthCookies(response);
    return response;
  }

  const payload = await readBackendJson<unknown>(backendResponse);
  if (!backendResponse.ok) {
    const response = NextResponse.json({ message: "Session expired", error: "Unauthorized", statusCode: 401 }, { status: 401 });
    clearAuthCookies(response);
    return response;
  }

  const tokens = parseBackendTokensResponse(payload);
  if (!tokens) {
    const response = NextResponse.json({ message: "Unexpected authentication response", error: "Bad Gateway", statusCode: 502 }, { status: 502 });
    clearAuthCookies(response);
    return response;
  }

  const response = NextResponse.json({ ok: true as const }, { status: 200 });
  setAuthCookies(response, tokens);
  // Preserve access cookie presence; setAuthCookies sets both.
  void ACCESS_TOKEN_COOKIE;
  return response;
}
