import { NextResponse } from "next/server";
import { getApiBaseUrl } from "@/lib/auth/server";
const API = getApiBaseUrl();
export async function GET(request: Request): Promise<NextResponse> {
  const qs = new URL(request.url).searchParams.toString();
  const res = await fetch(`${API}/api/products${qs ? `?${qs}` : ""}`, { cache: "no-store" });
  const text = await res.text();
  return new NextResponse(text, { status: res.status, headers: { "content-type": res.headers.get("content-type") ?? "application/json" } });
}
