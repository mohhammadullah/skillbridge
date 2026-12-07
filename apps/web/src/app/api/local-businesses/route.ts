import { NextResponse } from "next/server";
import { authorizedBackendFetch, clearAuthCookies, errorResponse, readBackendJson, withMaybeRefreshedCookies } from "@/lib/auth/server";
const API = process.env.API_URL ?? process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";
type Err = { message?: string|string[]; error?: string; statusCode?: number } | null;
export async function GET(request: Request): Promise<NextResponse> {
  const qs = new URL(request.url).searchParams.toString();
  const res = await fetch(`${API}/api/local-businesses${qs ? `?${qs}` : ""}`, { cache: "no-store" });
  const text = await res.text();
  return new NextResponse(text, { status: res.status, headers: { "content-type": res.headers.get("content-type") ?? "application/json" } });
}
export async function POST(request: Request): Promise<NextResponse> {
  let body: unknown; try { body = await request.json(); } catch { return NextResponse.json({ message: "Invalid JSON body", error: "Bad Request", statusCode: 400 }, { status: 400 }); }
  const { response, refreshedTokens } = await authorizedBackendFetch("/api/local-businesses", { method: "POST", body: JSON.stringify(body) });
  const payload = await readBackendJson<unknown>(response);
  if (!response.ok) { const e = errorResponse(response, payload as Err, "Failed"); if (response.status===401) clearAuthCookies(e); return withMaybeRefreshedCookies(e, refreshedTokens); }
  return withMaybeRefreshedCookies(NextResponse.json(payload, { status: response.status }), refreshedTokens);
}
