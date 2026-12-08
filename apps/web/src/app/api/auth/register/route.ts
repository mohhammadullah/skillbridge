import { NextResponse } from "next/server";
import {
  backendFetch,
  backendUnavailableResponse,
  clearAuthCookies,
  errorResponse,
  parseBackendAuthResponse,
  readBackendJson,
  setAuthCookies,
  toSessionResponse,
} from "@/lib/auth/server";
import type { AuthSessionResponse } from "@/lib/auth/types";
import { checkRateLimit, rateLimitResponse } from "@/lib/rate-limit";

export async function POST(request: Request): Promise<NextResponse<AuthSessionResponse | { message: string; error: string; statusCode: number }>> {
  const rl = checkRateLimit(request, { key: "auth-register", limit: 5, windowMs: 10 * 60 * 1000 });
  if (!rl.allowed) return rateLimitResponse(rl.resetAt) as NextResponse<AuthSessionResponse | { message: string; error: string; statusCode: number }>;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ message: "Invalid JSON body", error: "Bad Request", statusCode: 400 }, { status: 400 });
  }

  let backendResponse: Response;
  try {
    backendResponse = await backendFetch("/api/auth/register", {
      method: "POST",
      body: JSON.stringify(body),
    });
  } catch {
    const response = backendUnavailableResponse();
    clearAuthCookies(response);
    return response;
  }

  const payload = await readBackendJson<unknown>(backendResponse);
  if (!backendResponse.ok) {
    const response = errorResponse(backendResponse, payload as { message?: string | string[]; error?: string; statusCode?: number } | null, "Registration failed");
    clearAuthCookies(response);
    return response;
  }

  const parsed = parseBackendAuthResponse(payload);
  if (!parsed) {
    const response = NextResponse.json({ message: "Unexpected authentication response", error: "Bad Gateway", statusCode: 502 }, { status: 502 });
    clearAuthCookies(response);
    return response;
  }

  const response = NextResponse.json(toSessionResponse(parsed.user), { status: 201 });
  setAuthCookies(response, parsed.tokens);
  return response;
}
