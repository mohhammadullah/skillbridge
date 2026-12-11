import { NextResponse } from "next/server";
import { authorizedBackendFetch, backendFetch, clearAuthCookies, errorResponse, readBackendJson, withMaybeRefreshedCookies } from "@/lib/auth/server";
type Ctx = { params: Promise<{ id: string }> };

export async function GET(_request: Request, ctx: Ctx): Promise<NextResponse> {
  const { id } = await ctx.params;
  const response = await backendFetch(`/api/appointment-services/${encodeURIComponent(id)}`, { method: "GET", cache: "no-store" });
  const payload = await readBackendJson<unknown>(response);
  if (!response.ok) {
    return NextResponse.json(
      (payload && typeof payload === "object" ? payload : { message: "Failed to load appointment service", error: "Bad Gateway", statusCode: response.status }),
      { status: response.status },
    );
  }
  return NextResponse.json(payload ?? { message: "Appointment service not found" }, { status: payload === null ? 404 : response.status });
}

export async function PATCH(request: Request, ctx: Ctx): Promise<NextResponse> {
  const { id } = await ctx.params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ message: "Invalid JSON body", error: "Bad Request", statusCode: 400 }, { status: 400 });
  }
  const { response, refreshedTokens } = await authorizedBackendFetch(`/api/appointment-services/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(body) });
  const payload = await readBackendJson<unknown>(response);
  if (!response.ok) {
    const e = errorResponse(response, payload as { message?: string | string[]; error?: string; statusCode?: number } | null, "Failed to update appointment service");
    if (response.status === 401) clearAuthCookies(e);
    return withMaybeRefreshedCookies(e, refreshedTokens);
  }
  return withMaybeRefreshedCookies(NextResponse.json(payload), refreshedTokens);
}
