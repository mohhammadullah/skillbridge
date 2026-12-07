import { NextResponse } from "next/server";
import { authorizedBackendFetch, clearAuthCookies, errorResponse, readBackendJson, withMaybeRefreshedCookies } from "@/lib/auth/server";
type Ctx = { params: Promise<{ id: string }> };
export async function GET(request: Request, context: Ctx): Promise<NextResponse> {
  const { id } = await context.params;
  const url = new URL(request.url);
  const qs = url.searchParams.toString();
  const path = `/api/conversations/${encodeURIComponent(id)}/messages${qs ? `?${qs}` : ""}`;
  const { response, refreshedTokens } = await authorizedBackendFetch(path, { method: "GET" });
  const payload = await readBackendJson<unknown>(response);
  if (!response.ok) { const err = errorResponse(response, payload as { message?: string|string[]; error?: string; statusCode?: number } | null, "Failed to load messages"); if (response.status===401) clearAuthCookies(err); return withMaybeRefreshedCookies(err, refreshedTokens); }
  return withMaybeRefreshedCookies(NextResponse.json(payload), refreshedTokens);
}
export async function POST(request: Request, context: Ctx): Promise<NextResponse> {
  const { id } = await context.params;
  let body: unknown; try { body = await request.json(); } catch { return NextResponse.json({ message: "Invalid JSON body", error: "Bad Request", statusCode: 400 }, { status: 400 }); }
  const { response, refreshedTokens } = await authorizedBackendFetch(`/api/conversations/${encodeURIComponent(id)}/messages`, { method: "POST", body: JSON.stringify(body) });
  const payload = await readBackendJson<unknown>(response);
  if (!response.ok) { const err = errorResponse(response, payload as { message?: string|string[]; error?: string; statusCode?: number } | null, "Failed to send message"); if (response.status===401) clearAuthCookies(err); return withMaybeRefreshedCookies(err, refreshedTokens); }
  return withMaybeRefreshedCookies(NextResponse.json(payload, { status: response.status }), refreshedTokens);
}
