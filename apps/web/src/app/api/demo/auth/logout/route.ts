import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { clearDemoAuthCookies, DEMO_REFRESH_TOKEN_COOKIE, demoBackendFetch, isDemoConfigured } from "@/lib/demo/server";

export async function POST(): Promise<NextResponse<{ ok: true }>> {
  const response = NextResponse.json({ ok: true as const }, { status: 200 });
  try {
    if (isDemoConfigured()) {
      const refreshToken = (await cookies()).get(DEMO_REFRESH_TOKEN_COOKIE)?.value;
      if (refreshToken) {
        await demoBackendFetch("/api/auth/logout", { method: "POST", body: JSON.stringify({ refreshToken }) }).catch(() => undefined);
      }
    }
  } catch { /* best-effort revoke; cookies are cleared regardless */ }
  clearDemoAuthCookies(response);
  return response;
}
