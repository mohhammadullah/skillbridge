"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { RequireAuth } from "@/components/auth/require-auth";
import { Alert } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { Card, CardContent } from "@/components/ui/card";

type Order = { id:string; orderNumber:string; status:string; createdAt:string; contract:{title:string; contractNumber:string}; freelancer:{name:string|null} };

function statusClass(status: string): string {
  if (status === "COMPLETED") return "bg-emerald-50 text-emerald-700 border-emerald-100";
  if (status === "CANCELLED") return "bg-muted text-muted-foreground border-border";
  if (status === "IN_PROGRESS" || status === "DELIVERED") return "bg-accent-soft text-primary border-blue-100";
  return "bg-amber-50 text-amber-700 border-amber-100";
}

export default function CustomerOrdersPage() {
  const [items, setItems] = useState<Order[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => { (async () => { try { const r = await fetch("/api/orders", { cache: "no-store" }); const d = await r.json().catch(()=>null); if (!r.ok) throw new Error((d as {message?:string}|null)?.message ?? "Failed to load orders"); setItems(Array.isArray(d)?d:[]); } catch(e){ setError(e instanceof Error?e.message:"Failed to load orders"); } finally { setLoading(false); } })(); }, []);
  return (
    <RequireAuth roles={["CUSTOMER","ADMIN"]}>
      <div className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Customer</p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy sm:text-4xl">Orders</h1>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">Track delivery, request revisions, and confirm completion.</p>
          </div>
          <div className="rounded-xl border border-border bg-card px-4 py-3 text-sm"><span className="text-muted-foreground">Total: </span><span className="font-semibold text-navy">{items.length}</span></div>
        </div>
        {error ? <Alert variant="destructive">{error}</Alert> : null}
        {loading ? <div className="space-y-3">{Array.from({length:3}).map((_,i)=><Skeleton key={i} className="h-24 rounded-2xl border border-border" />)}</div> : null}
        {!loading && items.length===0 ? <Card><CardContent className="py-14 text-center"><p className="font-semibold text-navy">No orders yet</p><p className="mt-2 text-sm text-muted-foreground">Orders created from accepted contracts will appear here.</p></CardContent></Card> : null}
        {!loading ? <div className="space-y-3">{items.map((o)=>(<Link key={o.id} href={`/dashboard/customer/orders/${o.id}`} className="block group"><Card className="transition-[box-shadow,border-color,transform] group-hover:-translate-y-0.5 group-hover:shadow-md"><CardContent className="p-5 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-semibold text-navy group-hover:text-primary">{o.contract.title}</p>
              <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${statusClass(o.status)}`}>{o.status.replaceAll("_"," ")}</span>
            </div>
            <p className="mt-1 text-sm text-muted-foreground">{o.orderNumber} · {o.freelancer.name ?? "Freelancer"}</p>
            <p className="mt-2 text-xs text-muted-foreground">Created {new Date(o.createdAt).toLocaleString()}</p>
          </div>
          <span className="text-sm font-medium text-primary shrink-0">View details</span>
        </CardContent></Card></Link>))}</div> : null}
      </div>
    </RequireAuth>
  );
}
