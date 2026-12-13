import { NextResponse } from "next/server";
import { authorizedBackendFetch, clearAuthCookies, errorResponse, readBackendJson, withMaybeRefreshedCookies } from "@/lib/auth/server";
import { checkRateLimit, rateLimitResponse } from "@/lib/rate-limit";

async function proxy(request: Request, method: string, fallback: string): Promise<NextResponse> {
  const rl = checkRateLimit(request, { key: "ai-chat-conversations", limit: 60, windowMs: 60 * 1000 });
  if (!rl.allowed) return rateLimitResponse(rl.resetAt) as NextResponse;
  let body: string | undefined;
  if (method !== "GET") {
    try {
      body = JSON.stringify(await request.json());
    } catch {
      return NextResponse.json({ message: "Invalid JSON body", error: "Bad Request", statusCode: 400 }, { status: 400 });
    }
  }
  const qs = method === "GET" ? new URL(request.url).searchParams.toString() : "";
  const { response, refreshedTokens } = await authorizedBackendFetch(`/api/ai/chat/conversations${qs ? `?${qs}` : ""}`, { method, ...(body ? { body } : {}) });
  const payload = await readBackendJson<unknown>(response);
  if (!response.ok) { const err = errorResponse(response, payload as { message?: string|string[]; error?: string; statusCode?: number } | null, fallback); if (response.status===401) clearAuthCookies(err); return withMaybeRefreshedCookies(err, refreshedTokens); }
  return withMaybeRefreshedCookies(NextResponse.json(payload, { status: response.status }), refreshedTokens);
}

export async function GET(request: Request): Promise<NextResponse> {
  return proxy(request, "GET", "Failed to load conversations");
}

export async function POST(request: Request): Promise<NextResponse> {
  return proxy(request, "POST", "Failed to create conversation");
}

export async function DELETE(request: Request): Promise<NextResponse> {
  return proxy(request, "DELETE", "Failed to delete conversations");
}
