import { NextResponse } from "next/server";
import { authorizedBackendFetch, clearAuthCookies, errorResponse, readBackendJson, withMaybeRefreshedCookies } from "@/lib/auth/server";
import { checkRateLimit, rateLimitResponse } from "@/lib/rate-limit";

type Params = { params: Promise<{ id: string }> };

async function proxy(request: Request, id: string, method: string, fallback: string): Promise<NextResponse> {
  const rl = checkRateLimit(request, { key: "ai-chat-conversation", limit: 60, windowMs: 60 * 1000 });
  if (!rl.allowed) return rateLimitResponse(rl.resetAt) as NextResponse;
  let body: string | undefined;
  if (method === "PATCH") {
    try {
      body = JSON.stringify(await request.json());
    } catch {
      return NextResponse.json({ message: "Invalid JSON body", error: "Bad Request", statusCode: 400 }, { status: 400 });
    }
  }
  const { response, refreshedTokens } = await authorizedBackendFetch(`/api/ai/chat/conversations/${encodeURIComponent(id)}`, { method, ...(body ? { body } : {}) });
  const payload = await readBackendJson<unknown>(response);
  if (!response.ok) { const err = errorResponse(response, payload as { message?: string|string[]; error?: string; statusCode?: number } | null, fallback); if (response.status===401) clearAuthCookies(err); return withMaybeRefreshedCookies(err, refreshedTokens); }
  return withMaybeRefreshedCookies(NextResponse.json(payload, { status: response.status }), refreshedTokens);
}

export async function GET(request: Request, { params }: Params): Promise<NextResponse> {
  const { id } = await params;
  return proxy(request, id, "GET", "Failed to load conversation");
}

export async function PATCH(request: Request, { params }: Params): Promise<NextResponse> {
  const { id } = await params;
  return proxy(request, id, "PATCH", "Failed to rename conversation");
}

export async function DELETE(request: Request, { params }: Params): Promise<NextResponse> {
  const { id } = await params;
  return proxy(request, id, "DELETE", "Failed to delete conversation");
}
