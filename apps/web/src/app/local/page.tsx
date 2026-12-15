"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { StatusBadge } from "@/components/ui/status-badge";

type B={id:string;name:string;slug:string;description:string;district:string|null;area:string|null;category:{name:string}|null;isVerified:boolean};
async function readJsonSafe<T>(res: Response): Promise<T | null> { const t = await res.text(); if (!t) return null; try { return JSON.parse(t) as T; } catch { return null; } }

export default function LocalMarketplacePage(){
  const [items,setItems]=useState<B[]>([]); const [q,setQ]=useState(""); const [district,setDistrict]=useState(""); const [err,setErr]=useState<string|null>(null); const [loading,setLoading]=useState(true);
  const load=async()=>{ setLoading(true); setErr(null); try{ const params=new URLSearchParams(); if(q.trim()) params.set('q',q.trim()); if(district.trim()) params.set('district',district.trim()); const r=await fetch(`/api/local-businesses?${params.toString()}`,{cache:'no-store'}); const d=await readJsonSafe<{items?:B[]; message?:string}>(r); if(!r.ok) throw new Error(d?.message ?? 'Could not load businesses.'); setItems(Array.isArray(d?.items)?d.items:[]);}catch(e){setErr(e instanceof Error?e.message:'Could not load businesses.'); setItems([]);} finally{ setLoading(false);} };
  useEffect(()=>{void load();},[]);

  return <main className="min-h-screen bg-background"><SiteHeader />
    <div className="container-page py-8 sm:py-10 space-y-6">
      <div>
        <p className="section-kicker">Local Marketplace</p>
        <h1 className="mt-2 text-4xl font-bold tracking-tight text-navy">Find local businesses</h1>
        <p className="section-desc">Discover businesses, services, and local providers in your area.</p>
      </div>
      <Card><CardContent className="p-4 sm:p-5"><div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
        <Input value={q} onChange={e=>setQ(e.target.value)} placeholder="Search business" aria-label="Search businesses" className="sm:max-w-xs" />
        <Input value={district} onChange={e=>setDistrict(e.target.value)} placeholder="District" aria-label="District" className="sm:max-w-xs" />
        <Button onClick={()=>void load()} disabled={loading}>{loading?"Searching...":"Search"}</Button>
      </div></CardContent></Card>
      {err?<Alert variant="destructive">{err}</Alert>:null}
      {loading ? <div className="space-y-3">{Array.from({length:4}).map((_,i)=><div key={i} className="animate-pulse motion-reduce:animate-none rounded-2xl border bg-card p-5"><div className="h-5 w-1/3 rounded bg-muted"/><div className="mt-3 h-4 w-2/3 rounded bg-muted"/></div>)}</div> : null}
      {!loading && !err ? <>
        <p className="text-sm text-muted-foreground">{items.length} business{items.length===1?"":"es"}</p>
        <div className="space-y-3">{items.map(b=><Card key={b.id} className="transition-[box-shadow,border-color,transform] hover:shadow-md"><CardContent className="p-5 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-semibold text-navy">{b.name}</p>
              {b.isVerified ? <StatusBadge status="VERIFIED" /> : null}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">{b.category?.name ?? 'Business'} · {[b.area,b.district].filter(Boolean).join(', ') || 'Location not specified'}</p>
            <p className="mt-3 line-clamp-2 text-sm leading-6 text-muted-foreground">{b.description}</p>
          </div>
          <Button variant="outline" size="sm" asChild className="shrink-0"><Link href={`/local/${b.slug}`}>View business</Link></Button>
        </CardContent></Card>)}</div>
        {items.length===0?<Card><CardContent className="py-14 text-center"><p className="text-lg font-semibold text-navy">No active businesses found</p><p className="mt-2 text-sm text-muted-foreground">Try a different search or district.</p></CardContent></Card>:null}
      </> : null}
    </div>
    <SiteFooter />
  </main>;
}
