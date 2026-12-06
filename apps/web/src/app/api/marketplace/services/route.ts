import { NextResponse } from "next/server";
import { authorizedBackendFetch, backendFetch, clearAuthCookies, errorResponse, readBackendJson, withMaybeRefreshedCookies } from "@/lib/auth/server";

export async function GET(request: Request): Promise<NextResponse> {
  const url = new URL(request.url);
  const response = await backendFetch(`/api/services${url.search}`, { method: "GET" });
  const payload = await readBackendJson<unknown>(response);
  return NextResponse.json(payload ?? { items: [], meta: { page: 1, limit: 20, total: 0, totalPages: 1 } }, { status: response.status });
}

export async function POST(request: Request): Promise<NextResponse> {
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ message: "Invalid JSON body", error: "Bad Request", statusCode: 400 }, { status: 400 }); }

  const { response, refreshedTokens } = await authorizedBackendFetch("/api/services", {
    method: "POST",
    body: JSON.stringify(body),
  });
  const payload = await readBackendJson<unknown>(response);
  if (!response.ok) {
    const err = errorResponse(response, payload as { message?: string | string[]; error?: string; statusCode?: number } | null, "Failed to create service");
    if (response.status === 401) clearAuthCookies(err);
    return withMaybeRefreshedCookies(err, refreshedTokens);
  }
  return withMaybeRefreshedCookies(NextResponse.json(payload, { status: response.status }), refreshedTokens);
}
