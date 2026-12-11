import { NextResponse } from "next/server";
import { authorizedBackendFetch, clearAuthCookies, errorResponse, readBackendJson, withMaybeRefreshedCookies } from "@/lib/auth/server";
type Ctx = { params: Promise<{ appointmentBookingId: string }> };
export async function POST(_request: Request, context: Ctx): Promise<NextResponse> {
  const { appointmentBookingId } = await context.params;
  const { response, refreshedTokens } = await authorizedBackendFetch(`/api/conversations/appointment/${encodeURIComponent(appointmentBookingId)}`, { method: "POST" });
  const payload = await readBackendJson<unknown>(response);
  if (!response.ok) { const err = errorResponse(response, payload as { message?: string|string[]; error?: string; statusCode?: number } | null, "Failed to open conversation"); if (response.status===401) clearAuthCookies(err); return withMaybeRefreshedCookies(err, refreshedTokens); }
  return withMaybeRefreshedCookies(NextResponse.json(payload, { status: response.status }), refreshedTokens);
}
