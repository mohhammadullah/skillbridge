"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";

type Product = { id:string; title:string; description:string; priceCents:number; currency:string; stockQuantity:number; category:string|null; sellerProfile:{displayName:string} };

function formatMoney(cents: number, currency: string) {
  try { return new Intl.NumberFormat("en-BD", { style: "currency", currency, maximumFractionDigits: 2 }).format(cents / 100); } catch { return `${currency} ${(cents/100).toFixed(2)}`; }
}
async function readJsonSafe<T>(res: Response): Promise<T | null> { const t = await res.text(); if (!t) return null; try { return JSON.parse(t) as T; } catch { return null; } }

export default function ProductsPage() {
  const [items,setItems]=useState<Product[]>([]);
  const [q,setQ]=useState("");
  const [error,setError]=useState<string|null>(null);
  const [loading,setLoading]=useState(true);

  const load=async()=>{ 
    setLoading(true); setError(null);
    try{
      const res=await fetch(`/api/products?q=${encodeURIComponent(q.trim())}`,{cache:"no-store"});
      const d=await readJsonSafe<{items?:Product[]; message?:string}>(res);
      if(!res.ok) throw new Error(d?.message ?? "Could not load products.");
      setItems(Array.isArray(d?.items) ? d.items : []);
    }catch(e){ setError(e instanceof Error?e.message:"Could not load products."); setItems([]); }
    finally{ setLoading(false); }
  };
  useEffect(()=>{void load();},[]);

  return <main className="min-h-screen bg-background"><SiteHeader />
    <div className="container-page py-8 sm:py-10 space-y-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="section-kicker">Marketplace</p>
          <h1 className="mt-2 text-4xl font-bold tracking-tight text-navy">Products</h1>
          <p className="section-desc">Browse products from marketplace sellers.</p>
        </div>
      </div>

      <Card><CardContent className="p-4 sm:p-5"><div className="flex flex-col gap-3 sm:flex-row">
        <Input value={q} onChange={e=>setQ(e.target.value)} placeholder="Search products" aria-label="Search products" className="sm:max-w-sm" onKeyDown={(e)=>{ if(e.key==='Enter') void load(); }} />
        <Button onClick={()=>void load()} disabled={loading}>{loading ? "Searching..." : "Search"}</Button>
      </div></CardContent></Card>

      {error?<Alert variant="destructive">{error}</Alert>:null}
      {loading ? <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{Array.from({length:6}).map((_,i)=><div key={i} className="animate-pulse motion-reduce:animate-none rounded-2xl border bg-card p-5"><div className="h-4 w-2/3 rounded bg-muted"/><div className="mt-3 h-4 w-1/3 rounded bg-muted"/><div className="mt-4 h-16 rounded bg-muted"/></div>)}</div> : null}

      {!loading && !error ? <>
        <p className="text-sm text-muted-foreground">{items.length} product{items.length===1?"":"s"}</p>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{items.map(p=>(
          <Card key={p.id} className="h-full transition-[box-shadow,border-color,transform] hover:-translate-y-0.5 hover:shadow-md"><CardContent className="flex h-full flex-col p-5">
            <div className="flex items-start justify-between gap-3">
              <p className="font-semibold text-navy leading-snug">{p.title}</p>
              {p.category ? <span className="rounded-full bg-muted px-2.5 py-1 text-[11px] font-medium text-muted-foreground">{p.category}</span> : null}
            </div>
            <p className="mt-3 text-lg font-semibold text-navy">{formatMoney(p.priceCents, p.currency)}</p>
            <p className="mt-1 text-xs text-muted-foreground">Stock {p.stockQuantity} · {p.sellerProfile.displayName}</p>
            <p className="mt-3 line-clamp-3 flex-1 text-sm leading-6 text-muted-foreground">{p.description}</p>
            <div className="mt-4 pt-4 border-t border-border/70"><Button size="sm" variant="outline" asChild><Link href={`/products/${p.id}`}>View product</Link></Button></div>
          </CardContent></Card>
        ))}</div>
        {items.length===0 ? <Card><CardContent className="py-14 text-center"><p className="text-lg font-semibold text-navy">No products found</p><p className="mt-2 text-sm text-muted-foreground">Try a different search or check back later.</p></CardContent></Card> : null}
      </> : null}
    </div>
    <SiteFooter />
  </main>;
}

