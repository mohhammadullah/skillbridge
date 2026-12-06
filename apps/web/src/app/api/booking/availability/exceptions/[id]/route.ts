import { NextResponse } from "next/server";
import { authorizedBackendFetch, clearAuthCookies, errorResponse, readBackendJson, withMaybeRefreshedCookies } from "@/lib/auth/server";

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const { id } = await context.params;
  const { response, refreshedTokens } = await authorizedBackendFetch(`/api/availability/exceptions/${encodeURIComponent(id)}`, { method: "DELETE" });
  const payload = await readBackendJson<unknown>(response);
  if (!response.ok) {
    const err = errorResponse(response, payload as { message?: string | string[]; error?: string; statusCode?: number } | null, "Failed to delete exception");
    if (response.status === 401) clearAuthCookies(err);
    return withMaybeRefreshedCookies(err, refreshedTokens);
  }
  return withMaybeRefreshedCookies(NextResponse.json(payload), refreshedTokens);
}