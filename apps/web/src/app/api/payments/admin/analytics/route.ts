import { NextResponse } from "next/server";
import { authorizedBackendFetch, clearAuthCookies, errorResponse, readBackendJson, withMaybeRefreshedCookies } from "@/lib/auth/server";

export async function GET(request: Request): Promise<NextResponse> {
  const qs = new URL(request.url).searchParams.toString();
  const { response, refreshedTokens } = await authorizedBackendFetch(`/api/payments/admin/analytics${qs ? `?${qs}` : ""}`, { method: "GET" });
  const payload = await readBackendJson<unknown>(response);
  if (!response.ok) { const err = errorResponse(response, payload as { message?: string|string[]; error?: string; statusCode?: number } | null, "Failed to load finance analytics"); if (response.status===401) clearAuthCookies(err); return withMaybeRefreshedCookies(err, refreshedTokens); }
  return withMaybeRefreshedCookies(NextResponse.json(payload), refreshedTokens);
}
