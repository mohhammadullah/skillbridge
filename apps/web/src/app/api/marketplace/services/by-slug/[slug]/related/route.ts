import { NextResponse } from "next/server";
import { backendFetch, readBackendJson } from "@/lib/auth/server";

export async function GET(request: Request, context: { params: Promise<{ slug: string }> }): Promise<NextResponse> {
  const { slug } = await context.params;
  const qs = new URL(request.url).searchParams.toString();
  const response = await backendFetch(`/api/services/${encodeURIComponent(slug)}/related${qs ? `?${qs}` : ""}`, { method: "GET" });
  const payload = await readBackendJson<unknown>(response);
  return NextResponse.json(payload ?? { items: [] }, { status: response.status });
}
