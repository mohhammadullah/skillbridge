"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";

type Service = { id:string; title:string; description:string; durationMin:number; priceMinor:number; currency:string; mode:string; providerProfile:{displayName:string} };

function formatMoney(minor: number, currency: string) {
  try { return new Intl.NumberFormat("en-BD", { style: "currency", currency, maximumFractionDigits: 2 }).format(minor / 100); } catch { return `${currency} ${(minor/100).toFixed(2)}`; }
}

export default function AppointmentsMarketplacePage(){
  const [items,setItems]=useState<Service[]>([]); const [q,setQ]=useState(""); const [error,setError]=useState<string|null>(null); const [loading,setLoading]=useState(true);
  const load=async()=>{ setLoading(true); setError(null); try{ const res=await fetch(`/api/appointments?q=${encodeURIComponent(q)}`,{cache:"no-store"}); const d=await res.json(); if(!res.ok) throw new Error((d as {message?:string})?.message ?? "Failed"); setItems(((d as {items?:Service[]}).items) ?? []);}catch(e){setError(e instanceof Error?e.message:"Failed");} finally{ setLoading(false);} };
  useEffect(()=>{void load();},[]);
  return <main className="min-h-screen bg-background"><SiteHeader />
    <div className="container-page py-8 space-y-6">
      <div>
        <p className="text-sm font-semibold uppercase tracking-[0.18em] text-electric-blue">Marketplace</p>
        <h1 className="mt-2 text-4xl font-bold tracking-tight text-navy">Appointment services</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">Book sessions with providers based on real availability.</p>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row"><Input value={q} onChange={e=>setQ(e.target.value)} placeholder="Search appointment services" className="sm:max-w-sm"/><Button onClick={()=>void load()} disabled={loading}>Search</Button></div>
      {error?<Alert variant="destructive">{error}</Alert>:null}
      {loading ? <p className="text-sm text-muted-foreground">Loading appointment services...</p> : null}
      {!loading ? <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{items.map(s=>(<Card key={s.id} className="h-full transition-shadow hover:shadow-md"><CardContent className="flex h-full flex-col p-5">
        <div className="flex items-start justify-between gap-3">
          <p className="font-semibold text-navy leading-snug">{s.title}</p>
          <span className="rounded-full bg-muted px-2.5 py-1 text-[11px] font-medium text-muted-foreground capitalize">{s.mode.toLowerCase()}</span>
        </div>
        <p className="mt-2 text-sm font-medium text-navy">{formatMoney(s.priceMinor, s.currency)}</p>
        <p className="mt-1 text-xs text-muted-foreground">{s.durationMin} min · {s.providerProfile.displayName}</p>
        <p className="mt-3 line-clamp-3 flex-1 text-sm leading-6 text-muted-foreground">{s.description}</p>
        <div className="mt-4"><Button size="sm" variant="outline" asChild><Link href={`/appointments/${s.id}`}>View & book</Link></Button></div>
      </CardContent></Card>))}{items.length===0?<Card className="sm:col-span-2 xl:col-span-3"><CardContent className="py-12 text-center text-sm text-muted-foreground">No appointment services found.</CardContent></Card>:null}</div> : null}
    </div>
    <SiteFooter />
  </main>;
}
