import { NextResponse } from "next/server";
import { errorResponse, readBackendJson } from "@/lib/auth/server";
import { authorizedDemoBackendFetch, clearDemoAuthCookies, demoUnavailableResponse, isDemoConfigured, resolveDemoReturnBaseUrl, withMaybeRefreshedDemoCookies } from "@/lib/demo/server";

type Ctx = { params: Promise<{ path: string[] }> };

const BOOKING_ACTIONS = new Set(["accept", "complete", "cancel", "reject"]);

/**
 * Whitelisted proxy to the isolated demo (test) backend. Only the demo BFF
 * ever talks to DEMO_API_URL, and only with demo-session tokens. Any path or
 * method outside the allowlist is rejected before reaching the test API;
 * production APIs are unreachable from this route by construction.
 */
function isAllowed(method: string, segments: string[]): boolean {
  const [a, b, c, d] = segments;
  if (a === "auth") return method === "GET" && segments.length === 2 && b === "me";
  // Test API routes are /api/bookings/* and /api/services/:id/available-slots
  // (the booking controller has no "booking" path prefix).
  if (a === "bookings") {
    if (method === "GET" && segments.length === 2) return true;
    if (method === "PATCH" && segments.length === 3 && c !== undefined && BOOKING_ACTIONS.has(c)) return true;
    return false;
  }
  if (a === "services") {
    return method === "GET" && segments.length === 3 && c === "available-slots";
  }
  if (a === "payouts") {
    return method === "GET" && segments.length === 2 && (b === "balance" || b === "me");
  }
  if (a === "payments") {
    if (method === "GET" && segments.length === 2 && (b === "me" || b === "provider-status")) return true;
    if (method === "GET" && segments.length === 3 && b === "earnings" && c === "me") return true;
    if (method === "POST" && segments.length === 4 && b === "bookings" && d === "initiate") return true;
    return false;
  }
  return false;
}

async function handle(request: Request, context: Ctx, method: "GET" | "POST" | "PATCH"): Promise<NextResponse> {
  if (!isDemoConfigured()) return demoUnavailableResponse();
  const segments = (await context.params).path;
  if (!isAllowed(method, segments)) {
    return NextResponse.json({ message: "Demo route not allowed", error: "Not Found", statusCode: 404 }, { status: 404 });
  }

  const url = new URL(request.url);
  const backendPath = `/api/${segments.map((s) => encodeURIComponent(s)).join("/")}${url.search}`;

  let body: string | undefined;
  if (method !== "GET") {
    const text = await request.text().catch(() => "");
    body = text;
    // Booking payment initiation: pin the Stripe return origin to THIS
    // deployment's demo origin (allowlist-validated by the test API).
    if (method === "POST" && segments[0] === "payments" && segments[1] === "bookings" && segments[3] === "initiate") {
      let parsed: Record<string, unknown> = {};
      try { parsed = text ? (JSON.parse(text) as Record<string, unknown>) : {}; } catch { parsed = {}; }
      if (typeof parsed.returnBaseUrl !== "string" || parsed.returnBaseUrl.length === 0) {
        const base = resolveDemoReturnBaseUrl(request);
        if (base) parsed.returnBaseUrl = base;
      }
      body = JSON.stringify(parsed);
    }
  }

  let response: Response;
  let refreshedTokens;
  try {
    ({ response, refreshedTokens } = await authorizedDemoBackendFetch(backendPath, { method, body }));
  } catch {
    return demoUnavailableResponse();
  }

  const payload = await readBackendJson<unknown>(response);
  if (!response.ok) {
    const err = errorResponse(response, payload as { message?: string | string[]; error?: string; statusCode?: number } | null, "Demo request failed");
    if (response.status === 401) clearDemoAuthCookies(err);
    return withMaybeRefreshedDemoCookies(err, refreshedTokens);
  }
  return withMaybeRefreshedDemoCookies(NextResponse.json(payload, { status: response.status }), refreshedTokens);
}

export async function GET(request: Request, context: Ctx): Promise<NextResponse> { return handle(request, context, "GET"); }
export async function POST(request: Request, context: Ctx): Promise<NextResponse> { return handle(request, context, "POST"); }
export async function PATCH(request: Request, context: Ctx): Promise<NextResponse> { return handle(request, context, "PATCH"); }
