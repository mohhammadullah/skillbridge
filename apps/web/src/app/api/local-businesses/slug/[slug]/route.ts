const API = process.env.API_URL ?? process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";
import { NextResponse } from "next/server";
type Ctx={params:Promise<{slug:string}>};
export async function GET(_r:Request,ctx:Ctx): Promise<NextResponse>{ const {slug}=await ctx.params; const res=await fetch(`${API}/api/local-businesses/slug/${encodeURIComponent(slug)}`,{cache:'no-store'}); const text=await res.text(); return new NextResponse(text,{status:res.status,headers:{'content-type':res.headers.get('content-type') ?? 'application/json'}});} 