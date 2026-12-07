import { NextResponse } from "next/server";
const API = process.env.API_URL ?? process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";
type Ctx = { params: Promise<{ applicantId: string }> };
export async function GET(request: Request, context: Ctx): Promise<NextResponse> {
  const { applicantId } = await context.params;
  const qs = new URL(request.url).searchParams.toString();
  const res = await fetch(`${API}/api/provider-verification/status/${encodeURIComponent(applicantId)}${qs ? `?${qs}` : ""}`, { cache: "no-store" });
  const text = await res.text();
  return new NextResponse(text, { status: res.status, headers: { "content-type": res.headers.get("content-type") ?? "application/json" } });
}
