import { NextResponse } from "next/server";
import { authorizedBackendFetch, errorResponse, readBackendJson, withMaybeRefreshedCookies } from "@/lib/auth/server";

export async function POST(request: Request) {
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json({ message: "A file is required", error: "Bad Request", statusCode: 400 }, { status: 400 });
  }
  const outgoing = new FormData();
  outgoing.append("file", file);
  const { response, refreshedTokens } = await authorizedBackendFetch("/api/uploads/images", { method: "POST", body: outgoing });
  const payload = await readBackendJson<{ message?: string; error?: string }>(response);
  if (!response.ok) {
    return withMaybeRefreshedCookies(errorResponse(response, payload, "Image upload failed"), refreshedTokens);
  }
  const body = (await response.json().catch(() => null)) as { url?: string; key?: string; mimeType?: string; sizeBytes?: number } | null;
  if (!body?.url) {
    return NextResponse.json({ message: "Image upload failed", error: "Bad Gateway", statusCode: 502 }, { status: 502 });
  }
  return withMaybeRefreshedCookies(NextResponse.json(body), refreshedTokens);
}
