import { NextResponse } from "next/server";
import { authorizedBackendFetch, clearAuthCookies, errorResponse, readBackendJson, withMaybeRefreshedCookies } from "@/lib/auth/server";

export async function GET(request: Request): Promise<NextResponse> {
  const qs = new URL(request.url).searchParams.toString();
  const { response, refreshedTokens } = await authorizedBackendFetch(`/api/favorites${qs ? `?${qs}` : ""}`, { method: "GET" });
  const payload = await readBackendJson<unknown>(response);
  if (!response.ok) {
    const e = errorResponse(response, payload as { message?: string | string[]; error?: string; statusCode?: number } | null, "Failed to load favorites");
    if (response.status === 401) clearAuthCookies(e);
    return withMaybeRefreshedCookies(e, refreshedTokens);
  }
  return withMaybeRefreshedCookies(NextResponse.json(payload), refreshedTokens);
}

export async function DELETE(request: Request): Promise<NextResponse> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ message: "Invalid JSON body", error: "Bad Request", statusCode: 400 }, { status: 400 });
  }
  const { response, refreshedTokens } = await authorizedBackendFetch("/api/favorites", { method: "DELETE", body: JSON.stringify(body) });
  const payload = await readBackendJson<unknown>(response);
  if (!response.ok) {
    const e = errorResponse(response, payload as { message?: string | string[]; error?: string; statusCode?: number } | null, "Failed to remove favorite");
    if (response.status === 401) clearAuthCookies(e);
    return withMaybeRefreshedCookies(e, refreshedTokens);
  }
  return withMaybeRefreshedCookies(NextResponse.json(payload), refreshedTokens);
}
