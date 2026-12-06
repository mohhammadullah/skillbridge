import { NextResponse } from "next/server";
import { backendFetch, readBackendJson } from "@/lib/auth/server";

export async function GET(_request: Request, context: { params: Promise<{ slug: string }> }): Promise<NextResponse> {
  const { slug } = await context.params;
  const response = await backendFetch(`/api/services/${encodeURIComponent(slug)}`, { method: "GET" });
  const payload = await readBackendJson<unknown>(response);
  return NextResponse.json(payload ?? { message: "Not found" }, { status: response.status });
}
