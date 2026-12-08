"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { RequireAuth } from "@/components/auth/require-auth";
import { Alert } from "@/components/ui/alert";
import { Card, CardContent } from "@/components/ui/card";

type Order = { id:string; orderNumber:string; status:string; createdAt:string; contract:{title:string; contractNumber:string}; freelancer:{name:string|null} };

export default function CustomerOrdersPage() {
  const [items, setItems] = useState<Order[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => { (async () => { try { const r = await fetch("/api/orders", { cache: "no-store" }); const d = await r.json(); if (!r.ok) throw new Error(d?.message ?? "Failed"); setItems(Array.isArray(d)?d:[]); } catch(e){ setError(e instanceof Error?e.message:"Failed to load orders"); } finally { setLoading(false); } })(); }, []);
  return (
    <RequireAuth roles={["CUSTOMER","ADMIN"]}>
      <div className="space-y-6">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-electric-blue">Customer</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy">Orders</h1>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">Track delivery, request revisions, and confirm completion.</p>
        </div>
        {error ? <Alert variant="destructive">{error}</Alert> : null}
        {loading ? <p className="text-sm text-muted-foreground">Loading orders...</p> : null}
        {!loading && items.length===0 ? <Card><CardContent className="py-12 text-center text-sm text-muted-foreground">No orders yet.</CardContent></Card> : null}
        <div className="space-y-3">{items.map((o)=>(<Link key={o.id} href={`/dashboard/customer/orders/${o.id}`} className="block group"><Card className="transition-shadow group-hover:shadow-md"><CardContent className="p-5 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="font-semibold text-navy group-hover:text-electric-blue">{o.contract.title}</p>
            <p className="mt-1 text-sm text-muted-foreground">{o.orderNumber} · {o.freelancer.name ?? "Freelancer"}</p>
          </div>
          <span className="inline-flex w-fit rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground">{o.status}</span>
        </CardContent></Card></Link>))}</div>
      </div>
    </RequireAuth>
  );
}
