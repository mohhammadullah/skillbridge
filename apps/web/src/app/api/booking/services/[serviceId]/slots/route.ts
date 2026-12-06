import { NextResponse } from "next/server";
import { backendFetch, readBackendJson } from "@/lib/auth/server";

export async function GET(request: Request, context: { params: Promise<{ serviceId: string }> }): Promise<NextResponse> {
  const { serviceId } = await context.params;
  const url = new URL(request.url);
  const response = await backendFetch(`/api/services/${encodeURIComponent(serviceId)}/available-slots${url.search}`, { method: "GET" });
  const payload = await readBackendJson<unknown>(response);
  return NextResponse.json(payload ?? { slots: [] }, { status: response.status });
}
