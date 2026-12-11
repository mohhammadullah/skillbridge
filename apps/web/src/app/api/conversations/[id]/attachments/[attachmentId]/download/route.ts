import { NextResponse } from "next/server";
import { authorizedBackendFetch, clearAuthCookies, errorResponse, readBackendJson, withMaybeRefreshedCookies } from "@/lib/auth/server";

type Ctx = { params: Promise<{ id: string; attachmentId: string }> };

export async function GET(_request: Request, context: Ctx): Promise<NextResponse> {
  const { id, attachmentId } = await context.params;
  const { response, refreshedTokens } = await authorizedBackendFetch(
    `/api/conversations/${encodeURIComponent(id)}/attachments/${encodeURIComponent(attachmentId)}/download`,
    { method: "GET" },
  );
  if (!response.ok) {
    const payload = await readBackendJson<unknown>(response);
    const err = errorResponse(response, payload as { message?: string | string[]; error?: string; statusCode?: number } | null, "Attachment download failed");
    if (response.status === 401) clearAuthCookies(err);
    return withMaybeRefreshedCookies(err, refreshedTokens);
  }
  const buffer = await response.arrayBuffer();
  const headers = new Headers();
  headers.set("Content-Type", response.headers.get("content-type") ?? "application/octet-stream");
  const disposition = response.headers.get("content-disposition");
  if (disposition) headers.set("Content-Disposition", disposition);
  headers.set("Cache-Control", "private, no-store");
  headers.set("X-Content-Type-Options", "nosniff");
  return withMaybeRefreshedCookies(new NextResponse(buffer, { status: 200, headers }), refreshedTokens);
}
