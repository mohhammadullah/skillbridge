import { NextResponse } from "next/server";
import { authorizedBackendFetch, clearAuthCookies, errorResponse, readBackendJson, withMaybeRefreshedCookies } from "@/lib/auth/server";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: Ctx): Promise<NextResponse> {
  const { id } = await context.params;
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json({ message: "A file is required", error: "Bad Request", statusCode: 400 }, { status: 400 });
  }
  const outgoing = new FormData();
  outgoing.append("file", file);
  const caption = form?.get("caption");
  if (typeof caption === "string" && caption.trim()) outgoing.append("caption", caption);
  const { response, refreshedTokens } = await authorizedBackendFetch(`/api/conversations/${encodeURIComponent(id)}/attachments`, { method: "POST", body: outgoing });
  const payload = await readBackendJson<unknown>(response);
  if (!response.ok) {
    const err = errorResponse(response, payload as { message?: string | string[]; error?: string; statusCode?: number } | null, "Attachment upload failed");
    if (response.status === 401) clearAuthCookies(err);
    return withMaybeRefreshedCookies(err, refreshedTokens);
  }
  return withMaybeRefreshedCookies(NextResponse.json(payload, { status: response.status }), refreshedTokens);
}
