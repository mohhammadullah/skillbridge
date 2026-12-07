import { NextResponse } from "next/server";
import { authorizedBackendFetch, clearAuthCookies, errorResponse, readBackendJson, withMaybeRefreshedCookies } from "@/lib/auth/server";
const API = process.env.API_URL ?? process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";
type Ctx = { params: Promise<{ id: string }> };
export async function GET(_request: Request, context: Ctx): Promise<NextResponse> {
  const { id } = await context.params;
  const res = await fetch(`${API}/api/projects/${encodeURIComponent(id)}`, { cache: "no-store" });
  const text = await res.text();
  return new NextResponse(text, { status: res.status, headers: { "content-type": res.headers.get("content-type") ?? "application/json" } });
}
export async function PATCH(request: Request, context: Ctx): Promise<NextResponse> {
  const { id } = await context.params;
  let body: unknown; try { body = await request.json(); } catch { return NextResponse.json({ message: "Invalid JSON body", error: "Bad Request", statusCode: 400 }, { status: 400 }); }
  const { response, refreshedTokens } = await authorizedBackendFetch(`/api/projects/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(body) });
  const payload = await readBackendJson<unknown>(response);
  if (!response.ok) { const e = errorResponse(response, payload as { message?: string|string[]; error?: string; statusCode?: number } | null, "Failed to update project"); if (response.status===401) clearAuthCookies(e); return withMaybeRefreshedCookies(e, refreshedTokens); }
  return withMaybeRefreshedCookies(NextResponse.json(payload), refreshedTokens);
}
