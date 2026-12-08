"use client";
import Link from "next/link";
import { useEffect,useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Card, CardContent } from "@/components/ui/card";

type O={id:string;orderNumber:string;status:string;totalCents:number;currency:string};
function money(cents:number,currency:string){ try{return new Intl.NumberFormat("en-BD",{style:"currency",currency,maximumFractionDigits:2}).format(cents/100);}catch{return `${currency} ${(cents/100).toFixed(2)}`;} }

export default function ProductOrdersPage(){
  const [items,setItems]=useState<O[]>([]); const [err,setErr]=useState<string|null>(null); const [loading,setLoading]=useState(true);
  useEffect(()=>{(async()=>{ try{const r=await fetch('/api/product-orders/me',{cache:'no-store'}); const d=await r.json(); if(!r.ok) throw new Error((d as {message?:string})?.message ?? 'Failed'); setItems((d as O[])??[]);}catch(e){setErr(e instanceof Error?e.message:'Failed');} finally{setLoading(false);} })();},[]);
  return <div className="space-y-6">
    <div><p className="text-sm font-semibold uppercase tracking-[0.18em] text-electric-blue">Customer</p><h1 className="mt-2 text-3xl font-bold tracking-tight text-navy">My product orders</h1><p className="mt-2 text-sm leading-6 text-muted-foreground">Track product purchases and payment status.</p></div>
    {err?<Alert variant="destructive">{err}</Alert>:null}
    {loading ? <p className="text-sm text-muted-foreground">Loading product orders...</p> : null}
    {!loading && items.length===0?<Card><CardContent className="py-12 text-center text-sm text-muted-foreground">No product orders yet.</CardContent></Card>:null}
    <div className="space-y-3">{items.map(o=><Link key={o.id} href={`/dashboard/customer/product-orders/${o.id}`} className="block group"><Card className="transition-shadow group-hover:shadow-md"><CardContent className="p-5 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"><div><p className="font-semibold text-navy group-hover:text-electric-blue">{o.orderNumber}</p><p className="mt-1 text-sm text-muted-foreground">{money(o.totalCents,o.currency)}</p></div><span className="inline-flex w-fit rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground">{o.status}</span></CardContent></Card></Link>)}</div>
  </div>;
}
