import { NextResponse } from "next/server";
import { authorizedBackendFetch, clearAuthCookies, errorResponse, readBackendJson, withMaybeRefreshedCookies } from "@/lib/auth/server";

export async function GET(request: Request): Promise<NextResponse> {
  const qs = new URL(request.url).searchParams.toString();
  const { response, refreshedTokens } = await authorizedBackendFetch(`/api/provider-verification/admin${qs ? `?${qs}` : ""}`, { method: "GET" });
  const payload = await readBackendJson<unknown>(response);
  if (!response.ok) { const e = errorResponse(response, payload as { message?: string|string[]; error?: string; statusCode?: number } | null, "Failed to load verifications"); if (response.status===401) clearAuthCookies(e); return withMaybeRefreshedCookies(e, refreshedTokens); }
  return withMaybeRefreshedCookies(NextResponse.json(payload), refreshedTokens);
}
