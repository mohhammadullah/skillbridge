"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";

type B={id:string;name:string;slug:string;description:string;district:string|null;area:string|null;category:{name:string}|null;isVerified:boolean};

export default function LocalMarketplacePage(){
  const [items,setItems]=useState<B[]>([]); const [q,setQ]=useState(""); const [district,setDistrict]=useState(""); const [err,setErr]=useState<string|null>(null); const [loading,setLoading]=useState(true);
  const load=async()=>{ setLoading(true); setErr(null); try{ const params=new URLSearchParams(); if(q) params.set('q',q); if(district) params.set('district',district); const r=await fetch(`/api/local-businesses?${params.toString()}`,{cache:'no-store'}); const d=await r.json(); if(!r.ok) throw new Error((d as {message?:string})?.message ?? 'Failed'); setItems(((d as {items?:B[]}).items) ?? []);}catch(e){setErr(e instanceof Error?e.message:'Failed');} finally{ setLoading(false);} };
  useEffect(()=>{void load();},[]);

  return <main className="min-h-screen bg-background"><SiteHeader />
    <div className="container-page py-8 space-y-6">
      <div>
        <p className="text-sm font-semibold uppercase tracking-[0.18em] text-electric-blue">Local Marketplace</p>
        <h1 className="mt-2 text-4xl font-bold tracking-tight text-navy">Find local businesses</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">Discover businesses, services, and local providers in your area.</p>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <Input value={q} onChange={e=>setQ(e.target.value)} placeholder="Search business" className="sm:max-w-xs" />
        <Input value={district} onChange={e=>setDistrict(e.target.value)} placeholder="District" className="sm:max-w-xs" />
        <Button onClick={()=>void load()} disabled={loading}>Search</Button>
      </div>
      {err?<Alert variant="destructive">{err}</Alert>:null}
      {loading ? <p className="text-sm text-muted-foreground">Loading businesses...</p> : null}
      {!loading ? <div className="space-y-3">{items.map(b=><Card key={b.id} className="transition-shadow hover:shadow-md"><CardContent className="p-5 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-semibold text-navy">{b.name}</p>
            {b.isVerified ? <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-700">Verified</span> : null}
          </div>
          <p className="mt-1 text-xs text-muted-foreground">{b.category?.name ?? 'Business'} · {[b.area,b.district].filter(Boolean).join(', ') || 'Location not specified'}</p>
          <p className="mt-2 line-clamp-2 text-sm leading-6 text-muted-foreground">{b.description}</p>
        </div>
        <Button variant="outline" size="sm" asChild className="shrink-0"><Link href={`/local/${b.slug}`}>View business</Link></Button>
      </CardContent></Card>)}{items.length===0?<Card><CardContent className="py-12 text-center text-sm text-muted-foreground">No active businesses found.</CardContent></Card>:null}</div> : null}
    </div>
    <SiteFooter />
  </main>;
}
