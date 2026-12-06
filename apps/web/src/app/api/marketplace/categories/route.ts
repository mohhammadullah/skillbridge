import { NextResponse } from "next/server";
import { backendFetch, readBackendJson } from "@/lib/auth/server";

export async function GET(): Promise<NextResponse> {
  const response = await backendFetch("/api/categories", { method: "GET" });
  const payload = await readBackendJson<unknown>(response);
  return NextResponse.json(payload ?? [], { status: response.status });
}
