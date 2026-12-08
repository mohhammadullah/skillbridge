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

type Product={id:string;title:string;description:string;priceCents:number;currency:string;stockQuantity:number};
function money(cents:number,currency:string){ try{return new Intl.NumberFormat("en-BD",{style:"currency",currency,maximumFractionDigits:2}).format(cents/100);}catch{return `${currency} ${(cents/100).toFixed(2)}`;} }

export default function ProductDetail(){
  const params=useParams<{productId:string}>();
  const [p,setP]=useState<Product|null>(null); const [qty,setQty]=useState("1"); const [msg,setMsg]=useState<string|null>(null); const [err,setErr]=useState<string|null>(null); const [loading,setLoading]=useState(true);
  useEffect(()=>{(async()=>{ setLoading(true); try{const r=await fetch(`/api/products/${params.productId}`,{cache:"no-store"}); const d=await r.json(); if(!r.ok) throw new Error((d as {message?:string})?.message ?? "Failed"); setP(d as Product);}catch(e){setErr(e instanceof Error?e.message:"Failed");} finally{setLoading(false);} })();},[params.productId]);
  const add=async()=>{ setErr(null); setMsg(null); try{ const r=await fetch('/api/cart/items',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({productId:params.productId,quantity:Number(qty)})}); const d=await r.json(); if(!r.ok) throw new Error((d as {message?:string})?.message ?? "Failed"); setMsg('Added to cart.'); }catch(e){setErr(e instanceof Error?e.message:"Failed");} };

  return <main className="min-h-screen bg-background"><SiteHeader />
    <div className="container-page py-8 space-y-6">
      <div className="flex items-center gap-2 text-sm"><Link href="/products" className="text-muted-foreground hover:text-navy">Products</Link><span className="text-muted-foreground">/</span><span className="font-medium text-navy">{p?.title ?? "Product"}</span></div>
      {err?<Alert variant="destructive">{err}</Alert>:null}
      {msg?<Alert>{msg}</Alert>:null}
      {loading ? <p className="text-sm text-muted-foreground">Loading product...</p> : null}
      {p ? <Card><CardContent className="p-6 sm:p-8 grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-electric-blue">Product</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy">{p.title}</h1>
          <p className="mt-3 text-sm leading-7 text-muted-foreground whitespace-pre-line">{p.description}</p>
        </div>
        <div className="rounded-2xl border bg-background p-5 space-y-4">
          <div><p className="text-sm text-muted-foreground">Price</p><p className="mt-1 text-2xl font-bold text-navy">{money(p.priceCents,p.currency)}</p></div>
          <p className="text-sm text-muted-foreground">Stock available: <span className="font-medium text-foreground">{p.stockQuantity}</span></p>
          <div className="space-y-2"><label className="text-sm font-medium text-navy" htmlFor="qty">Quantity</label><Input id="qty" className="w-28" value={qty} onChange={e=>setQty(e.target.value)} /></div>
          <Button onClick={()=>void add()} disabled={p.stockQuantity<=0} className="w-full sm:w-auto">Add to cart</Button>
        </div>
      </CardContent></Card> : null}
    </div>
    <SiteFooter />
  </main>;
}
