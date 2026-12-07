import { NextResponse } from "next/server";
import { authorizedBackendFetch, clearAuthCookies, errorResponse, readBackendJson, withMaybeRefreshedCookies } from "@/lib/auth/server";
type Ctx = { params: Promise<{ id: string }> };
export async function POST(_request: Request, context: Ctx): Promise<NextResponse> {
  const { id } = await context.params;
  const { response, refreshedTokens } = await authorizedBackendFetch(`/api/proposals/${encodeURIComponent(id)}/shortlist`, { method: "POST" });
  const payload = await readBackendJson<unknown>(response);
  if (!response.ok) { const e = errorResponse(response, payload as { message?: string|string[]; error?: string; statusCode?: number } | null, "Failed to shortlist proposal"); if (response.status===401) clearAuthCookies(e); return withMaybeRefreshedCookies(e, refreshedTokens); }
  return withMaybeRefreshedCookies(NextResponse.json(payload), refreshedTokens);
}
