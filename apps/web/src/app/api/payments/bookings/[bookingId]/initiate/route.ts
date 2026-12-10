import { NextResponse } from "next/server";
import { authorizedBackendFetch, clearAuthCookies, errorResponse, readBackendJson, withMaybeRefreshedCookies } from "@/lib/auth/server";
type Ctx = { params: Promise<{ bookingId: string }> };
export async function POST(request: Request, context: Ctx): Promise<NextResponse> {
  const { bookingId } = await context.params;
  let body: unknown; try { body = await request.json(); } catch { body = {}; }
  // Pin the provider return origin to this deployment's canonical frontend
  // origin (server-side env wins; otherwise the served host). The API
  // exact-match validates it against PAYMENT_RETURN_BASE_ALLOWLIST.
  const record = (body && typeof body === "object" && !Array.isArray(body) ? body : {}) as Record<string, unknown>;
  if (typeof record.returnBaseUrl !== "string" || record.returnBaseUrl.length === 0) {
    const configured = (process.env.PAYMENT_RETURN_BASE_URL ?? "").trim().replace(/\/+$/, "");
    const host = request.headers.get("host");
    const proto = request.headers.get("x-forwarded-proto") ?? "https";
    const base = configured || (host ? `${proto}://${host}` : "");
    if (base) record.returnBaseUrl = base;
  }
  body = record;
  const { response, refreshedTokens } = await authorizedBackendFetch(`/api/payments/bookings/${encodeURIComponent(bookingId)}/initiate`, { method: "POST", body: JSON.stringify(body) });
  const payload = await readBackendJson<unknown>(response);
  if (!response.ok) { const err = errorResponse(response, payload as { message?: string|string[]; error?: string; statusCode?: number } | null, "Failed to initiate payment"); if (response.status===401) clearAuthCookies(err); return withMaybeRefreshedCookies(err, refreshedTokens); }
  return withMaybeRefreshedCookies(NextResponse.json(payload, { status: response.status }), refreshedTokens);
}
