import { NextResponse } from "next/server";
import { authorizedBackendFetch, clearAuthCookies, errorResponse, readBackendJson, withMaybeRefreshedCookies } from "@/lib/auth/server";

export async function GET(): Promise<NextResponse> {
  const { response, refreshedTokens } = await authorizedBackendFetch("/api/notifications/preferences", { method: "GET" });
  const payload = await readBackendJson<unknown>(response);
  if (!response.ok) { const err = errorResponse(response, payload as { message?: string|string[]; error?: string; statusCode?: number } | null, "Failed to load notification preferences"); if (response.status===401) clearAuthCookies(err); return withMaybeRefreshedCookies(err, refreshedTokens); }
  return withMaybeRefreshedCookies(NextResponse.json(payload), refreshedTokens);
}

export async function PUT(request: Request): Promise<NextResponse> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ message: "Invalid JSON body", error: "Bad Request", statusCode: 400 }, { status: 400 });
  }
  const { response, refreshedTokens } = await authorizedBackendFetch("/api/notifications/preferences", { method: "PUT", body: JSON.stringify(body) });
  const payload = await readBackendJson<unknown>(response);
  if (!response.ok) { const err = errorResponse(response, payload as { message?: string|string[]; error?: string; statusCode?: number } | null, "Failed to save notification preferences"); if (response.status===401) clearAuthCookies(err); return withMaybeRefreshedCookies(err, refreshedTokens); }
  return withMaybeRefreshedCookies(NextResponse.json(payload), refreshedTokens);
}
