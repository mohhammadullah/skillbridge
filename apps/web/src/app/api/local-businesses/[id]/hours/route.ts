import { NextResponse } from "next/server";
import { authorizedBackendFetch, clearAuthCookies, errorResponse, readBackendJson, withMaybeRefreshedCookies } from "@/lib/auth/server";

type Ctx = { params: Promise<{ id: string }> };

async function proxy(response: Response, refreshedTokens: Parameters<typeof withMaybeRefreshedCookies>[1], fallback: string) {
  const payload = await readBackendJson<unknown>(response);
  if (!response.ok) {
    const e = errorResponse(response, payload as { message?: string | string[]; error?: string; statusCode?: number } | null, fallback);
    if (response.status === 401) clearAuthCookies(e);
    return withMaybeRefreshedCookies(e, refreshedTokens);
  }
  return withMaybeRefreshedCookies(NextResponse.json(payload), refreshedTokens);
}

export async function GET(_request: Request, ctx: Ctx): Promise<NextResponse> {
  const { id } = await ctx.params;
  const { response, refreshedTokens } = await authorizedBackendFetch(`/api/local-businesses/${encodeURIComponent(id)}/hours`, { method: "GET" });
  return proxy(response, refreshedTokens, "Failed to load business hours");
}

export async function PUT(request: Request, ctx: Ctx): Promise<NextResponse> {
  const { id } = await ctx.params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ message: "Invalid JSON body", error: "Bad Request", statusCode: 400 }, { status: 400 });
  }
  const { response, refreshedTokens } = await authorizedBackendFetch(`/api/local-businesses/${encodeURIComponent(id)}/hours`, { method: "PUT", body: JSON.stringify(body) });
  return proxy(response, refreshedTokens, "Failed to save business hours");
}
