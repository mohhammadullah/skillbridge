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

type Biz={id:string;name:string;description:string;phone:string|null;publicEmail:string|null;websiteUrl:string|null;addressLine1:string;district:string|null;area:string|null;isVerified:boolean;category:{name:string}|null;sellerProfile?:{products:{id:string;title:string;priceCents:number;currency:string}[]}|null;appointmentProviderProfile?:{services:{id:string;title:string;durationMin:number;priceMinor:number;currency:string}[]}|null};

function money(minor:number,currency:string){ try { return new Intl.NumberFormat("en-BD",{style:"currency",currency,maximumFractionDigits:2}).format(minor/100); } catch { return `${currency} ${(minor/100).toFixed(2)}`; } }

export default function LocalBusinessDetail(){
  const params=useParams<{slug:string}>();
  const [b,setB]=useState<Biz|null>(null); const [err,setErr]=useState<string|null>(null); const [msg,setMsg]=useState<string|null>(null); const [subject,setSubject]=useState(''); const [message,setMessage]=useState(''); const [loading,setLoading]=useState(true);

  useEffect(()=>{(async()=>{ setLoading(true); try{const r=await fetch(`/api/local-businesses/slug/${encodeURIComponent(params.slug)}`,{cache:'no-store'}); const d=await r.json(); if(!r.ok) throw new Error((d as {message?:string})?.message ?? 'Failed'); setB(d as Biz);}catch(e){setErr(e instanceof Error?e.message:'Failed');} finally{ setLoading(false);} })();},[params.slug]);

  const inquire=async()=>{ if(!b) return; setErr(null); setMsg(null); try{ const r=await fetch(`/api/local-businesses/${b.id}/inquiries`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({subject,message})}); const d=await r.json(); if(!r.ok) throw new Error((d as {message?:string})?.message ?? 'Failed'); setMsg('Inquiry sent.'); setSubject(''); setMessage(''); }catch(e){setErr(e instanceof Error?e.message:'Failed');}};

  return <main className="min-h-screen bg-background"><SiteHeader />
    <div className="container-page py-8 space-y-6">
      <div className="flex items-center gap-2 text-sm"><Link href="/local" className="text-muted-foreground hover:text-navy">Local businesses</Link><span className="text-muted-foreground">/</span><span className="font-medium text-navy">{b?.name ?? "Details"}</span></div>
      {err?<Alert variant="destructive">{err}</Alert>:null}
      {msg?<Alert>{msg}</Alert>:null}
      {loading ? <p className="text-sm text-muted-foreground">Loading business...</p> : null}
      {b ? <>
        <Card><CardContent className="p-6 space-y-3">
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-electric-blue">Local Business</p>
          <div className="flex flex-wrap items-center gap-2"><h1 className="text-3xl font-bold tracking-tight text-navy">{b.name}</h1>{b.isVerified?<span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700">Verified</span>:null}</div>
          <p className="text-sm text-muted-foreground">{b.category?.name ?? 'Business'} · {[b.area,b.district].filter(Boolean).join(', ') || 'Location not specified'}</p>
          <p className="text-sm leading-7 text-muted-foreground whitespace-pre-line">{b.description}</p>
          <div className="grid gap-2 text-sm text-foreground sm:grid-cols-2">
            <p><span className="text-muted-foreground">Address:</span> {b.addressLine1}</p>
            {b.phone?<p><span className="text-muted-foreground">Phone:</span> {b.phone}</p>:null}
            {b.publicEmail?<p><span className="text-muted-foreground">Email:</span> {b.publicEmail}</p>:null}
            {b.websiteUrl?<p><span className="text-muted-foreground">Website:</span> <a className="text-electric-blue hover:underline" href={b.websiteUrl} target="_blank" rel="noreferrer">{b.websiteUrl}</a></p>:null}
          </div>
        </CardContent></Card>

        {b.sellerProfile?.products?.length ? <Card><CardContent className="p-6 space-y-3"><h2 className="text-lg font-semibold text-navy">Products</h2><div className="grid gap-3 sm:grid-cols-2">{b.sellerProfile.products.map(p=><div key={p.id} className="rounded-xl border p-4"><p className="font-medium text-navy">{p.title}</p><p className="mt-1 text-sm text-muted-foreground">{money(p.priceCents,p.currency)}</p></div>)}</div></CardContent></Card> : null}
        {b.appointmentProviderProfile?.services?.length ? <Card><CardContent className="p-6 space-y-3"><h2 className="text-lg font-semibold text-navy">Appointment services</h2><div className="grid gap-3 sm:grid-cols-2">{b.appointmentProviderProfile.services.map(s=><div key={s.id} className="rounded-xl border p-4"><p className="font-medium text-navy">{s.title}</p><p className="mt-1 text-sm text-muted-foreground">{s.durationMin} min · {money(s.priceMinor,s.currency)}</p></div>)}</div></CardContent></Card> : null}

        <Card><CardContent className="p-6 space-y-4"><div><h2 className="text-lg font-semibold text-navy">Send inquiry</h2><p className="mt-1 text-sm text-muted-foreground">Contact this business directly through the platform.</p></div><div className="space-y-2"><label className="text-sm font-medium text-navy">Subject</label><Input placeholder="How can they help?" value={subject} onChange={e=>setSubject(e.target.value)} /></div><div className="space-y-2"><label className="text-sm font-medium text-navy">Message</label><Input placeholder="Write your message" value={message} onChange={e=>setMessage(e.target.value)} /></div><Button onClick={()=>void inquire()} disabled={!subject||!message}>Send inquiry</Button></CardContent></Card>
      </> : null}
    </div>
    <SiteFooter />
  </main>;
}
