"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";

type S={id:string;title:string;description:string;durationMin:number;priceMinor:number;currency:string;providerProfile:{displayName:string;timezone:string}};
type Slot={startAt:string;endAt:string;label:string};
function money(minor:number,currency:string){ try{return new Intl.NumberFormat("en-BD",{style:"currency",currency,maximumFractionDigits:2}).format(minor/100);}catch{return `${currency} ${(minor/100).toFixed(2)}`;} }

export default function AppointmentDetail(){
  const params=useParams<{serviceId:string}>();
  const [svc,setSvc]=useState<S|null>(null); const [date,setDate]=useState(''); const [slots,setSlots]=useState<Slot[]>([]); const [msg,setMsg]=useState<string|null>(null); const [err,setErr]=useState<string|null>(null); const [loading,setLoading]=useState(true);
  useEffect(()=>{(async()=>{ setLoading(true); try{const r=await fetch(`/api/appointment-services/${params.serviceId}`,{cache:'no-store'}); const d=await r.json(); if(!r.ok) throw new Error((d as {message?:string})?.message ?? 'Failed'); setSvc(d as S);}catch(e){setErr(e instanceof Error?e.message:'Failed');} finally{setLoading(false);} })();},[params.serviceId]);
  const loadSlots=async()=>{ setErr(null); try{ const r=await fetch(`/api/appointment-services/${params.serviceId}/availability?date=${encodeURIComponent(date)}`,{cache:'no-store'}); const d=await r.json(); if(!r.ok) throw new Error((d as {message?:string})?.message ?? 'Failed'); setSlots(((d as {slots?:Slot[]}).slots) ?? []);}catch(e){setErr(e instanceof Error?e.message:'Failed');}};
  const book=async(startAt:string)=>{ setErr(null); setMsg(null); try{ const r=await fetch('/api/appointments',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({serviceId:params.serviceId,startAt})}); const d=await r.json(); if(!r.ok) throw new Error((d as {message?:string})?.message ?? 'Failed'); setMsg('Appointment requested.'); await loadSlots(); }catch(e){setErr(e instanceof Error?e.message:'Failed');}};

  return <main className="min-h-screen bg-background"><SiteHeader />
    <div className="container-page py-8 space-y-6">
      <div className="flex items-center gap-2 text-sm"><Link href="/appointments" className="text-muted-foreground hover:text-navy">Appointments</Link><span className="text-muted-foreground">/</span><span className="font-medium text-navy">{svc?.title ?? "Service"}</span></div>
      {err?<Alert variant="destructive">{err}</Alert>:null}
      {msg?<Alert>{msg}</Alert>:null}
      {loading ? <p className="text-sm text-muted-foreground">Loading service...</p> : null}
      {svc ? <Card><CardContent className="p-6 sm:p-8 space-y-3">
        <p className="text-sm font-semibold uppercase tracking-[0.18em] text-electric-blue">Appointment service</p>
        <h1 className="text-3xl font-bold tracking-tight text-navy">{svc.title}</h1>
        <p className="text-sm text-muted-foreground">{svc.durationMin} min · {money(svc.priceMinor,svc.currency)} · {svc.providerProfile.displayName} · Timezone: {svc.providerProfile.timezone}</p>
        <p className="text-sm leading-7 text-muted-foreground whitespace-pre-line">{svc.description}</p>
      </CardContent></Card> : null}

      <Card><CardContent className="p-6 space-y-4">
        <div><h2 className="text-lg font-semibold text-navy">Available slots</h2><p className="mt-1 text-sm text-muted-foreground">Select a date to load available times.</p></div>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end"><div className="space-y-2"><label className="text-sm font-medium text-navy">Date</label><Input type="date" value={date} onChange={e=>setDate(e.target.value)} className="sm:w-56" /></div><Button onClick={()=>void loadSlots()} disabled={!date}>Load slots</Button></div>
        <div className="flex flex-wrap gap-2">{slots.map(s=><Button key={s.startAt} variant="outline" size="sm" onClick={()=>void book(s.startAt)}>{s.label}</Button>)}{date && slots.length===0 ? <p className="text-sm text-muted-foreground">No slots available for this date.</p> : null}</div>
      </CardContent></Card>
    </div>
    <SiteFooter />
  </main>;
}
