"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { RequireAuth } from "@/components/auth/require-auth";
import { Alert } from "@/components/ui/alert";
import { Card, CardContent } from "@/components/ui/card";

type Order = { id:string; orderNumber:string; status:string; createdAt:string; contract:{title:string; contractNumber:string}; customer:{name:string|null} };

export default function FreelancerOrdersPage() {
  const [items, setItems] = useState<Order[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => { (async () => { try { const r = await fetch("/api/orders", { cache: "no-store" }); const d = await r.json(); if (!r.ok) throw new Error(d?.message ?? "Failed"); setItems(Array.isArray(d)?d:[]); } catch(e){ setError(e instanceof Error?e.message:"Failed to load orders"); } finally { setLoading(false); } })(); }, []);
  return (
    <RequireAuth roles={["FREELANCER","ADMIN"]}>
      <div className="space-y-6">
        <div><p className="text-electric-blue text-sm font-semibold uppercase tracking-[0.18em]">Freelancer</p><h1 className="text-navy mt-2 text-3xl font-bold tracking-tight">Orders</h1><p className="text-muted-foreground mt-2 text-sm">Start work, submit deliveries, and track order progress.</p></div>
        {error ? <Alert variant="destructive">{error}</Alert> : null}
        {loading ? <p className="text-muted-foreground text-sm">Loading...</p> : null}
        {!loading && items.length===0 ? <Card><CardContent className="py-10 text-center text-sm text-muted-foreground">No orders yet.</CardContent></Card> : null}
        <div className="space-y-3">{items.map((o)=>(<Link key={o.id} href={`/dashboard/freelancer/orders/${o.id}`} className="block"><Card><CardContent className="p-5"><p className="text-navy font-semibold">{o.contract.title}</p><p className="text-muted-foreground text-sm">{o.orderNumber} · {o.status} · {o.customer.name ?? "Customer"}</p></CardContent></Card></Link>))}</div>
      </div>
    </RequireAuth>
  );
}
