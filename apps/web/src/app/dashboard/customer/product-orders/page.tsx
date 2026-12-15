"use client";
import Link from "next/link";
import { useEffect,useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { Card, CardContent } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/status-badge";

type O={id:string;orderNumber:string;status:string;totalCents:number;currency:string};
function money(cents:number,currency:string){ try{return new Intl.NumberFormat("en-BD",{style:"currency",currency,maximumFractionDigits:2}).format(cents/100);}catch{return `${currency} ${(cents/100).toFixed(2)}`;} }


export default function ProductOrdersPage(){
  const [items,setItems]=useState<O[]>([]); const [err,setErr]=useState<string|null>(null); const [loading,setLoading]=useState(true);
  useEffect(()=>{(async()=>{ try{const r=await fetch('/api/product-orders/me',{cache:'no-store'}); const d=await r.json().catch(()=>null); if(!r.ok) throw new Error((d as {message?:string}|null)?.message ?? 'Failed to load product orders'); setItems(Array.isArray(d)?(d as O[]):[]);}catch(e){setErr(e instanceof Error?e.message:'Failed to load product orders');} finally{setLoading(false);} })();},[]);
  return <div className="space-y-6">
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between"><div><p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Customer</p><h1 className="mt-2 text-3xl font-bold tracking-tight text-navy sm:text-4xl">Product orders</h1><p className="mt-2 text-sm leading-6 text-muted-foreground">Track product purchases and payment status.</p></div><div className="rounded-xl border border-border bg-card px-4 py-3 text-sm"><span className="text-muted-foreground">Total: </span><span className="font-semibold text-navy">{items.length}</span></div></div>
    {err?<Alert variant="destructive">{err}</Alert>:null}
    {loading ? <div className="space-y-3">{Array.from({length:3}).map((_,i)=><Skeleton key={i} className="h-24 rounded-2xl border border-border" />)}</div> : null}
    {!loading && items.length===0?<Card><CardContent className="py-14 text-center"><p className="font-semibold text-navy">No product orders yet</p><p className="mt-2 text-sm text-muted-foreground">Your marketplace purchases will appear here.</p></CardContent></Card>:null}
    {!loading ? <div className="space-y-3">{items.map(o=><Link key={o.id} href={`/dashboard/customer/product-orders/${o.id}`} className="block group"><Card className="transition-[box-shadow,border-color,transform] group-hover:-translate-y-0.5 group-hover:shadow-md"><CardContent className="p-5 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between"><div><div className="flex flex-wrap items-center gap-2"><p className="font-semibold text-navy group-hover:text-primary">{o.orderNumber}</p><StatusBadge status={o.status} /></div><p className="mt-2 text-sm text-muted-foreground">{money(o.totalCents,o.currency)}</p></div><span className="text-sm font-medium text-primary">View details</span></CardContent></Card></Link>)}</div> : null}
  </div>;
}
