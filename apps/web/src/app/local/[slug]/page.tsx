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

type BizHour={dayOfWeek:number;openTime:string;closeTime:string;isClosed:boolean};
type BizOverride={id:string;date:string;isClosed:boolean;openTime:string|null;closeTime:string|null;reason:string|null};
type Biz={id:string;name:string;description:string;phone:string|null;publicEmail:string|null;websiteUrl:string|null;addressLine1:string;district:string|null;area:string|null;isVerified:boolean;logoUrl:string|null;coverImageUrl:string|null;timezone:string;hours:BizHour[];overrides:BizOverride[];category:{name:string}|null;sellerProfile?:{products:{id:string;title:string;priceCents:number;currency:string}[]}|null;appointmentProviderProfile?:{services:{id:string;title:string;durationMin:number;priceMinor:number;currency:string}[]}|null};

const DAY_NAMES=["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];
function todayInTz(tz:string){ try{ return new Intl.DateTimeFormat("en-CA",{timeZone:tz,year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date()); }catch{ return new Date().toISOString().slice(0,10); } }

function money(minor:number,currency:string){ try { return new Intl.NumberFormat("en-BD",{style:"currency",currency,maximumFractionDigits:2}).format(minor/100); } catch { return `${currency} ${(minor/100).toFixed(2)}`; } }

export default function LocalBusinessDetail(){
  const params=useParams<{slug:string}>();
  const [b,setB]=useState<Biz|null>(null); const [err,setErr]=useState<string|null>(null); const [msg,setMsg]=useState<string|null>(null); const [subject,setSubject]=useState(''); const [message,setMessage]=useState(''); const [loading,setLoading]=useState(true);

  useEffect(()=>{let cancelled=false;(async()=>{ setLoading(true); setErr(null); try{const r=await fetch(`/api/local-businesses/slug/${encodeURIComponent(params.slug)}`,{cache:'no-store'}); const d=await r.json().catch(()=>null); if(!r.ok){ if(r.status===404) throw new Error("Business not found."); if(r.status===400) throw new Error("This business link is invalid."); throw new Error((d as {message?:string}|null)?.message ?? 'Could not load this business.'); } if(!cancelled) setB(d as Biz);}catch(e){ if(!cancelled) setErr(e instanceof Error?e.message:'Could not load this business.');} finally{ if(!cancelled) setLoading(false);} })(); return ()=>{cancelled=true};},[params.slug]);

  const inquire=async()=>{ if(!b) return; setErr(null); setMsg(null); try{ const r=await fetch(`/api/local-businesses/${b.id}/inquiries`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({subject,message})}); const d=await r.json().catch(()=>null); if(!r.ok) throw new Error((d as {message?:string}|null)?.message ?? 'Failed to send inquiry.'); setMsg('Inquiry sent.'); setSubject(''); setMessage(''); }catch(e){setErr(e instanceof Error?e.message:'Failed to send inquiry.');}};

  return <main className="min-h-screen bg-background"><SiteHeader />
    <div className="container-page py-8 space-y-6">
      <div className="flex items-center gap-2 text-sm"><Link href="/local" className="text-muted-foreground hover:text-navy">Local businesses</Link><span className="text-muted-foreground">/</span><span className="font-medium text-navy">{b?.name ?? "Details"}</span></div>
      {msg?<Alert>{msg}</Alert>:null}
      {loading ? <div className="animate-pulse motion-reduce:animate-none rounded-2xl border bg-card p-8"><div className="h-8 w-2/3 rounded bg-muted" /><div className="mt-4 h-4 w-full rounded bg-muted" /><div className="mt-2 h-4 w-5/6 rounded bg-muted" /></div> : null}
      {!loading && err && !b ? <Card><CardContent className="space-y-4 py-10 text-center"><p className="text-lg font-semibold text-navy">Business unavailable</p><p className="text-sm text-muted-foreground">{err}</p><div><Button variant="outline" asChild><Link href="/local">Back to local businesses</Link></Button></div></CardContent></Card> : null}
      {!loading && b ? <>
        {err ? <Alert variant="destructive">{err}</Alert> : null}
        {b.coverImageUrl ? <Card className="overflow-hidden"><CardContent className="p-0"><img src={b.coverImageUrl} alt="" className="max-h-64 w-full object-cover" /></CardContent></Card> : null}
        <Card><CardContent className="p-6 space-y-3">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Local Business</p>
          <div className="flex flex-wrap items-center gap-3">
            {b.logoUrl ? <img src={b.logoUrl} alt="" className="h-14 w-14 rounded-xl border border-border object-contain" /> : null}
            <h1 className="text-3xl font-bold tracking-tight text-navy sm:text-4xl">{b.name}</h1>
            {b.isVerified?<span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700">Verified</span>:null}
          </div>
          <p className="text-sm text-muted-foreground">{b.category?.name ?? 'Business'} · {[b.area,b.district].filter(Boolean).join(', ') || 'Location not specified'}</p>
          <p className="text-sm leading-7 text-muted-foreground whitespace-pre-line">{b.description}</p>
          <div className="grid gap-2 text-sm text-foreground sm:grid-cols-2">
            <p><span className="text-muted-foreground">Address:</span> {b.addressLine1}</p>
            {b.phone?<p><span className="text-muted-foreground">Phone:</span> {b.phone}</p>:null}
            {b.publicEmail?<p><span className="text-muted-foreground">Email:</span> {b.publicEmail}</p>:null}
            {b.websiteUrl?<p><span className="text-muted-foreground">Website:</span> <a className="text-primary hover:underline" href={b.websiteUrl} target="_blank" rel="noreferrer">{b.websiteUrl}</a></p>:null}
          </div>
        </CardContent></Card>

        {b.hours?.length ? <Card><CardContent className="p-6 space-y-3"><h2 className="text-lg font-semibold text-navy">Opening hours</h2><div className="grid gap-1.5 text-sm sm:grid-cols-2">{DAY_NAMES.map((name,day)=>{ const rule=b.hours.find(h=>h.dayOfWeek===day); return <p key={day} className="flex justify-between rounded-lg border border-border px-3 py-2"><span className="font-medium text-navy">{name}</span><span className="text-muted-foreground">{!rule ? "Hours not set" : rule.isClosed ? "Closed" : `${rule.openTime} – ${rule.closeTime}`}</span></p>; })}</div>{b.overrides?.filter(o=>o.date.slice(0,10)>=todayInTz(b.timezone)).length ? <div className="space-y-1.5 border-t border-border pt-3"><p className="text-sm font-medium text-navy">Upcoming exceptions</p>{b.overrides.filter(o=>o.date.slice(0,10)>=todayInTz(b.timezone)).slice(0,5).map(o=><p key={o.id} className="text-sm text-muted-foreground">{o.date.slice(0,10)} — {o.isClosed ? "Closed" : `Open ${o.openTime} – ${o.closeTime}`}{o.reason ? ` · ${o.reason}` : ""}</p>)}</div> : null}<p className="text-xs text-muted-foreground">Times in {b.timezone}.</p></CardContent></Card> : null}

        {b.sellerProfile?.products?.length ? <Card><CardContent className="p-6 space-y-3"><h2 className="text-lg font-semibold text-navy">Products</h2><div className="grid gap-3 sm:grid-cols-2">{b.sellerProfile.products.map(p=><div key={p.id} className="rounded-xl border p-4"><p className="font-medium text-navy">{p.title}</p><p className="mt-1 text-sm text-muted-foreground">{money(p.priceCents,p.currency)}</p></div>)}</div></CardContent></Card> : null}
        {b.appointmentProviderProfile?.services?.length ? <Card><CardContent className="p-6 space-y-3"><h2 className="text-lg font-semibold text-navy">Appointment services</h2><div className="grid gap-3 sm:grid-cols-2">{b.appointmentProviderProfile.services.map(s=><div key={s.id} className="rounded-xl border p-4"><p className="font-medium text-navy">{s.title}</p><p className="mt-1 text-sm text-muted-foreground">{s.durationMin} min · {money(s.priceMinor,s.currency)}</p></div>)}</div></CardContent></Card> : null}

        <Card><CardContent className="p-6 space-y-4"><div><h2 className="text-lg font-semibold text-navy">Send inquiry</h2><p className="mt-1 text-sm text-muted-foreground">Contact this business directly through the platform.</p></div><div className="space-y-2"><label className="text-sm font-medium text-navy">Subject</label><Input placeholder="How can they help?" value={subject} onChange={e=>setSubject(e.target.value)} /></div><div className="space-y-2"><label className="text-sm font-medium text-navy">Message</label><Input placeholder="Write your message" value={message} onChange={e=>setMessage(e.target.value)} /></div><Button onClick={()=>void inquire()} disabled={!subject||!message}>Send inquiry</Button></CardContent></Card>
      </> : null}
    </div>
    <SiteFooter />
  </main>;
}
