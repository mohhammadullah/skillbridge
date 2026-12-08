import { NextResponse } from "next/server";
import {
  authorizedBackendFetch,
  clearAuthCookies,
  errorResponse,
  readBackendJson,
  withMaybeRefreshedCookies,
} from "@/lib/auth/server";

export async function POST(request: Request): Promise<NextResponse> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { message: "Invalid JSON body", error: "Bad Request", statusCode: 400 },
      { status: 400 },
    );
  }

  const { response, refreshedTokens } = await authorizedBackendFetch("/api/admin/categories", {
    method: "POST",
    body: JSON.stringify(body),
  });
  const payload = await readBackendJson<unknown>(response);
  if (!response.ok) {
    const err = errorResponse(
      response,
      payload as { message?: string | string[]; error?: string; statusCode?: number } | null,
      "Failed to create category",
    );
    if (response.status === 401) clearAuthCookies(err);
    return withMaybeRefreshedCookies(err, refreshedTokens);
  }
  return withMaybeRefreshedCookies(NextResponse.json(payload, { status: response.status }), refreshedTokens);
}
