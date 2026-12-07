import { NextResponse } from "next/server";
import { authorizedBackendFetch, clearAuthCookies, errorResponse, readBackendJson, withMaybeRefreshedCookies } from "@/lib/auth/server";
type Ctx = { params: Promise<{ id: string }> };
export async function PATCH(_request: Request, context: Ctx): Promise<NextResponse> {
  const { id } = await context.params;
  
  const { response, refreshedTokens } = await authorizedBackendFetch(`/api/contracts/${encodeURIComponent(id)}/accept`, { method: "PATCH" });
  const payload = await readBackendJson<unknown>(response);
  if (!response.ok) { const err = errorResponse(response, payload as { message?: string|string[]; error?: string; statusCode?: number } | null, "Failed to accept contract"); if (response.status===401) clearAuthCookies(err); return withMaybeRefreshedCookies(err, refreshedTokens); }
  return withMaybeRefreshedCookies(NextResponse.json(payload), refreshedTokens);
}
