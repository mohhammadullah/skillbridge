import { NextResponse } from "next/server";
import { authorizedBackendFetch, clearAuthCookies, errorResponse, readBackendJson, withMaybeRefreshedCookies } from "@/lib/auth/server";
import { checkRateLimit, rateLimitResponse } from "@/lib/rate-limit";

type Params = { params: Promise<{ id: string }> };

// SSE passthrough: pre-stream backend errors return as JSON; once the backend
// starts streaming, its event-stream body is forwarded unbuffered.
export async function POST(request: Request, { params }: Params): Promise<NextResponse> {
  const rl = checkRateLimit(request, { key: "ai-chat-messages", limit: 20, windowMs: 60 * 1000 });
  if (!rl.allowed) return rateLimitResponse(rl.resetAt) as NextResponse;
  const { id } = await params;
  let body: string;
  try {
    body = JSON.stringify(await request.json());
  } catch {
    return NextResponse.json({ message: "Invalid JSON body", error: "Bad Request", statusCode: 400 }, { status: 400 });
  }
  const { response, refreshedTokens } = await authorizedBackendFetch(`/api/ai/chat/conversations/${encodeURIComponent(id)}/messages`, { method: "POST", body });
  if (!response.ok) {
    const payload = await readBackendJson<unknown>(response);
    const err = errorResponse(response, payload as { message?: string|string[]; error?: string; statusCode?: number } | null, "AI chat is unavailable right now.");
    if (response.status===401) clearAuthCookies(err);
    return withMaybeRefreshedCookies(err, refreshedTokens);
  }
  const streamed = new NextResponse(response.body, {
    status: 200,
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      "x-accel-buffering": "no",
    },
  });
  return withMaybeRefreshedCookies(streamed, refreshedTokens);
}
