import { NextResponse } from "next/server";
import { authorizedBackendFetch, clearAuthCookies, errorResponse, readBackendJson, withMaybeRefreshedCookies } from "@/lib/auth/server";

export async function GET(request: Request): Promise<NextResponse> {
  const url = new URL(request.url);
  const { response, refreshedTokens } = await authorizedBackendFetch(`/api/admin/services/pending${url.search}`, { method: "GET" });
  const payload = await readBackendJson<unknown>(response);
  if (!response.ok) {
    const err = errorResponse(response, payload as { message?: string | string[]; error?: string; statusCode?: number } | null, "Failed to load pending services");
    if (response.status === 401) clearAuthCookies(err);
    return withMaybeRefreshedCookies(err, refreshedTokens);
  }
  return withMaybeRefreshedCookies(NextResponse.json(payload, { status: response.status }), refreshedTokens);
}
