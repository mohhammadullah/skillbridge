import { NextResponse } from "next/server";
import { backendFetch, readBackendJson } from "@/lib/auth/server";
type Ctx = { params: Promise<{ id: string }> };

export async function GET(_request: Request, ctx: Ctx): Promise<NextResponse> {
  const { id } = await ctx.params;
  const response = await backendFetch(`/api/appointment-services/${encodeURIComponent(id)}`, { method: "GET", cache: "no-store" });
  const payload = await readBackendJson<unknown>(response);
  if (!response.ok) {
    return NextResponse.json(
      (payload && typeof payload === "object" ? payload : { message: "Failed to load appointment service", error: "Bad Gateway", statusCode: response.status }),
      { status: response.status },
    );
  }
  return NextResponse.json(payload ?? { message: "Appointment service not found" }, { status: payload === null ? 404 : response.status });
}
