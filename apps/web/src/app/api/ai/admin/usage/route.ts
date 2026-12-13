import { NextResponse } from "next/server";
import { authorizedBackendFetch, clearAuthCookies, errorResponse, readBackendJson, withMaybeRefreshedCookies } from "@/lib/auth/server";
import { checkRateLimit, rateLimitResponse } from "@/lib/rate-limit";

// Phase 9 follow-up: BFF parity for the admin-only AI usage endpoint
// (backend enforces ADMIN; customers receive 403, unauthenticated 401).
export async function GET(request: Request): Promise<NextResponse> {
  const rl = checkRateLimit(request, { key: "ai-admin-usage", limit: 30, windowMs: 60 * 1000 });
  if (!rl.allowed) return rateLimitResponse(rl.resetAt) as NextResponse;
  const { response, refreshedTokens } = await authorizedBackendFetch("/api/ai/admin/usage", { method: "GET" });
  const payload = await readBackendJson<unknown>(response);
  if (!response.ok) { const err = errorResponse(response, payload as { message?: string|string[]; error?: string; statusCode?: number } | null, "Failed to load AI usage"); if (response.status===401) clearAuthCookies(err); return withMaybeRefreshedCookies(err, refreshedTokens); }
  return withMaybeRefreshedCookies(NextResponse.json(payload), refreshedTokens);
}
