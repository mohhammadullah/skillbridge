"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";

type ServiceArea = { city?:string|null; district?:string|null; label?:string|null; latitude?:number|null; longitude?:number|null; radiusKm?:number|null };
type Service = { id:string; title:string; description:string; durationMin:number; priceMinor:number; currency:string; mode:string; locationLabel?:string|null; areas?:ServiceArea[]; providerProfile:{displayName:string; locationLabel?:string|null} };
type ServicesResponse = { items?: Service[]; message?: string; error?: string };

function formatMoney(minor: number, currency: string) {
  try { return new Intl.NumberFormat("en-BD", { style: "currency", currency, maximumFractionDigits: 2 }).format(minor / 100); } catch { return `${currency} ${(minor/100).toFixed(2)}`; }
}

async function readJsonSafe(res: Response): Promise<ServicesResponse | null> {
  const text = await res.text();
  if (!text) return null;
  try { return JSON.parse(text) as ServicesResponse; } catch { return null; }
}

export default function AppointmentsMarketplacePage(){
  const [items,setItems]=useState<Service[]>([]); const [q,setQ]=useState(""); const [city,setCity]=useState(""); const [district,setDistrict]=useState(""); const [mode,setMode]=useState(""); const [error,setError]=useState<string|null>(null); const [loading,setLoading]=useState(true);
  const load=async()=>{ 
    setLoading(true); setError(null);
    try{
      const params = new URLSearchParams();
      if (q.trim()) params.set("q", q.trim());
      if (city.trim()) params.set("city", city.trim());
      if (district.trim()) params.set("district", district.trim());
      if (mode) params.set("mode", mode);
      const qs = params.toString();
      const res=await fetch(`/api/appointment-services${qs?`?${qs}`:""}`,{cache:"no-store"});
      const d = await readJsonSafe(res);
      if(!res.ok) {
        const msg = d?.message ?? (res.status >= 500 ? "Appointment services are temporarily unavailable. Please try again." : "Could not load appointment services.");
        throw new Error(msg);
      }
      setItems(Array.isArray(d?.items) ? d.items : []);
    }catch(e){
      setError(e instanceof Error?e.message:"Could not load appointment services.");
      setItems([]);
    } finally{ setLoading(false);} 
  };
  useEffect(()=>{void load();},[]);
  return <main className="min-h-screen bg-background"><SiteHeader />
    <div className="container-page py-8 space-y-6">
      <div>
        <p className="section-kicker">Marketplace</p>
        <h1 className="mt-2 text-4xl font-bold tracking-tight text-navy">Appointment services</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">Book sessions with providers based on real availability.</p>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <Input value={q} onChange={e=>setQ(e.target.value)} placeholder="Search appointment services" aria-label="Search appointment services" className="sm:max-w-sm"/>
        <Input value={city} onChange={e=>setCity(e.target.value)} placeholder="City (e.g. Dhaka)" className="sm:max-w-[180px]" aria-label="City"/>
        <Input value={district} onChange={e=>setDistrict(e.target.value)} placeholder="District (e.g. Mirpur)" className="sm:max-w-[180px]" aria-label="District"/>
        <Select value={mode} onChange={e=>setMode(e.target.value)} aria-label="Meeting mode" className="sm:w-44">
          <option value="">Any mode</option><option value="ONLINE">Online</option><option value="IN_PERSON">In person</option><option value="BOTH">Both</option>
        </Select>
        <Button onClick={()=>void load()} disabled={loading}>Search</Button>
      </div>
      {error?<Alert variant="destructive">{error}</Alert>:null}
      {loading ? <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-hidden="true">{Array.from({length:3}).map((_,i)=><Skeleton key={i} className="h-44 rounded-2xl border border-border" />)}</div> : null}
      {!loading && !error ? <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{items.map(s=>(<Card key={s.id} className="h-full transition-shadow hover:shadow-md"><CardContent className="flex h-full flex-col p-5">
        <div className="flex items-start justify-between gap-3">
          <p className="font-semibold text-navy leading-snug">{s.title}</p>
          <span className="rounded-full bg-muted px-2.5 py-1 text-[11px] font-medium text-muted-foreground capitalize">{s.mode.toLowerCase()}</span>
        </div>
        <p className="mt-2 text-sm font-medium text-navy">{formatMoney(s.priceMinor, s.currency)}</p>
        <p className="mt-1 text-xs text-muted-foreground">{s.durationMin} min · {s.providerProfile.displayName}{s.areas?.[0]?.city ? ` · ${s.areas[0].city}` : s.locationLabel ? ` · ${s.locationLabel}` : s.providerProfile.locationLabel ? ` · ${s.providerProfile.locationLabel}` : ""}</p>
        <p className="mt-3 line-clamp-3 flex-1 text-sm leading-6 text-muted-foreground">{s.description}</p>
        <div className="mt-4"><Button size="sm" variant="outline" asChild><Link href={`/appointments/${s.id}`}>View & book</Link></Button></div>
      </CardContent></Card>))}{items.length===0?<Card className="sm:col-span-2 xl:col-span-3"><CardContent className="py-12 text-center text-sm text-muted-foreground">No appointment services found.</CardContent></Card>:null}</div> : null}
    </div>
    <SiteFooter />
  </main>;
}
