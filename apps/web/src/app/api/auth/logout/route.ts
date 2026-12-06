import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { REFRESH_TOKEN_COOKIE, backendFetch, clearAuthCookies } from "@/lib/auth/server";

export async function POST(): Promise<NextResponse<{ ok: true }>> {
  const cookieStore = await cookies();
  const refreshToken = cookieStore.get(REFRESH_TOKEN_COOKIE)?.value;

  if (refreshToken) {
    try {
      await backendFetch("/api/auth/logout", {
        method: "POST",
        body: JSON.stringify({ refreshToken }),
      });
    } catch {
      // Best-effort: local session is still cleared even if backend is unreachable.
    }
  }

  const response = NextResponse.json({ ok: true as const }, { status: 200 });
  clearAuthCookies(response);
  return response;
}
