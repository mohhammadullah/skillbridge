import { NextResponse } from "next/server";
import {
  authorizedBackendFetch,
  clearAuthCookies,
  errorResponse,
  readBackendJson,
  withMaybeRefreshedCookies,
} from "@/lib/auth/server";

type Ctx = { params: Promise<{ id: string }> };

export async function DELETE(_request: Request, ctx: Ctx): Promise<NextResponse> {
  const { id } = await ctx.params;
  const { response, refreshedTokens } = await authorizedBackendFetch(`/api/admin/categories/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
  const payload = await readBackendJson<unknown>(response);
  if (!response.ok) {
    const err = errorResponse(
      response,
      payload as { message?: string | string[]; error?: string; statusCode?: number } | null,
      "Failed to delete category",
    );
    if (response.status === 401) clearAuthCookies(err);
    return withMaybeRefreshedCookies(err, refreshedTokens);
  }
  return withMaybeRefreshedCookies(NextResponse.json(payload, { status: response.status }), refreshedTokens);
}
