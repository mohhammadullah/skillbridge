import { NextResponse } from "next/server";
import { getApiBaseUrl } from "@/lib/auth/server";

const API = getApiBaseUrl();
type Ctx = { params: Promise<{ providerId: string }> };

export async function GET(_request: Request, context: Ctx): Promise<NextResponse> {
  const { providerId } = await context.params;
  const res = await fetch(`${API}/api/providers/${encodeURIComponent(providerId)}`, { cache: "no-store" });
  const text = await res.text();
  return new NextResponse(text, { status: res.status, headers: { "content-type": res.headers.get("content-type") ?? "application/json" } });
}
