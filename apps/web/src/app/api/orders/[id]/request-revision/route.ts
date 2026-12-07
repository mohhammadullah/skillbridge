import { NextResponse } from "next/server";
import { authorizedBackendFetch, clearAuthCookies, errorResponse, readBackendJson, withMaybeRefreshedCookies } from "@/lib/auth/server";
type Ctx = { params: Promise<{ id: string }> };
export async function PATCH(request: Request, context: Ctx): Promise<NextResponse> {
  const { id } = await context.params;
  let body: unknown; try { body = await request.json(); } catch { body = {}; }
  const { response, refreshedTokens } = await authorizedBackendFetch(`/api/orders/${encodeURIComponent(id)}/request-revision`, { method: "PATCH", body: JSON.stringify(body) });
  const payload = await readBackendJson<unknown>(response);
  if (!response.ok) { const err = errorResponse(response, payload as { message?: string|string[]; error?: string; statusCode?: number } | null, "Failed to request revision"); if (response.status===401) clearAuthCookies(err); return withMaybeRefreshedCookies(err, refreshedTokens); }
  return withMaybeRefreshedCookies(NextResponse.json(payload), refreshedTokens);
}
