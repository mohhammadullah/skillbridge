import { NextResponse } from "next/server";
import { authorizedBackendFetch, clearAuthCookies, errorResponse, readBackendJson, withMaybeRefreshedCookies } from "@/lib/auth/server";

export async function GET(req: Request): Promise<NextResponse> {
  const url = new URL(req.url);
  const qs = url.searchParams.toString();
  const { response, refreshedTokens } = await authorizedBackendFetch(`/api/payments/seller-earnings/me${qs ? `?${qs}` : ""}`, { method: "GET" });
  const payload = await readBackendJson<unknown>(response);
  if (!response.ok) { const err = errorResponse(response, payload as { message?: string|string[]; error?: string; statusCode?: number } | null, "Failed to load seller earnings"); if (response.status===401) clearAuthCookies(err); return withMaybeRefreshedCookies(err, refreshedTokens); }
  return withMaybeRefreshedCookies(NextResponse.json(payload), refreshedTokens);
}
