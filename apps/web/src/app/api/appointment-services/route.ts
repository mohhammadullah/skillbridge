import { NextResponse } from "next/server";
import { backendFetch, readBackendJson } from "@/lib/auth/server";

export async function GET(request: Request): Promise<NextResponse> {
  const url = new URL(request.url);
  const response = await backendFetch(`/api/appointment-services${url.search}`, { method: "GET", cache: "no-store" });
  const payload = await readBackendJson<unknown>(response);

  if (!response.ok) {
    return NextResponse.json(
      (payload && typeof payload === "object" ? payload : { message: "Failed to load appointment services", error: "Bad Gateway", statusCode: response.status }),
      { status: response.status },
    );
  }

  // Backend returns { items, meta } (or similar). Pass through safely.
  if (payload === null) {
    return NextResponse.json({ items: [], meta: { total: 0, page: 1, limit: 20, totalPages: 1 } }, { status: 200 });
  }

  return NextResponse.json(payload, { status: response.status });
}
