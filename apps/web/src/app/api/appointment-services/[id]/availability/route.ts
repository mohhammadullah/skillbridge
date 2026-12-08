import { NextResponse } from "next/server";
import { backendFetch, readBackendJson } from "@/lib/auth/server";
type Ctx = { params: Promise<{ id: string }> };

export async function GET(request: Request, ctx: Ctx): Promise<NextResponse> {
  const { id } = await ctx.params;
  const qs = new URL(request.url).searchParams.toString();
  const response = await backendFetch(`/api/appointment-services/${encodeURIComponent(id)}/availability${qs ? `?${qs}` : ""}`, { method: "GET", cache: "no-store" });
  const payload = await readBackendJson<unknown>(response);
  if (!response.ok) {
    return NextResponse.json(
      (payload && typeof payload === "object" ? payload : { message: "Failed to load availability", error: "Bad Gateway", statusCode: response.status }),
      { status: response.status },
    );
  }
  return NextResponse.json(payload ?? { slots: [] }, { status: response.status });
}
