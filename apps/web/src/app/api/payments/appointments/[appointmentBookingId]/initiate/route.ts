import { NextResponse } from "next/server";
import { authorizedBackendFetch, clearAuthCookies, errorResponse, readBackendJson, withMaybeRefreshedCookies } from "@/lib/auth/server";
type Ctx = { params: Promise<{ appointmentBookingId: string }> };
export async function POST(request: Request, context: Ctx): Promise<NextResponse> {
  const { appointmentBookingId } = await context.params;
  let body: unknown; try { body = await request.json(); } catch { body = {}; }
  const { response, refreshedTokens } = await authorizedBackendFetch(`/api/payments/appointments/${encodeURIComponent(appointmentBookingId)}/initiate`, { method: "POST", body: JSON.stringify(body) });
  const payload = await readBackendJson<unknown>(response);
  if (!response.ok) { const err = errorResponse(response, payload as { message?: string|string[]; error?: string; statusCode?: number } | null, "Failed to initiate payment"); if (response.status===401) clearAuthCookies(err); return withMaybeRefreshedCookies(err, refreshedTokens); }
  return withMaybeRefreshedCookies(NextResponse.json(payload, { status: response.status }), refreshedTokens);
}
