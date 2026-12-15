"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { RequireAuth } from "@/components/auth/require-auth";
import { Alert } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/ui/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

type Contract = { id: string; contractNumber: string; title: string; status: string; totalAmountCents: number; currency: string; customer: { name: string | null } };
function money(cents:number,currency:string){ try{return new Intl.NumberFormat("en-BD",{style:"currency",currency,maximumFractionDigits:2}).format(cents/100);}catch{return `${currency} ${(cents/100).toFixed(2)}`;} }

export default function FreelancerContractsPage() {
  const [items, setItems] = useState<Contract[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => { (async () => { try { const r = await fetch("/api/contracts", { cache: "no-store" }); const d = await r.json().catch(()=>null); if (!r.ok) throw new Error((d as {message?:string}|null)?.message ?? "Failed to load contracts"); setItems(Array.isArray(d) ? d : []); } catch (e) { setError(e instanceof Error ? e.message : "Failed to load contracts"); } finally { setLoading(false); } })(); }, []);
  return (
    <RequireAuth roles={["FREELANCER", "ADMIN"]}>
      <div className="space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"><div><p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Freelancer</p><h1 className="mt-2 text-3xl font-bold tracking-tight text-navy sm:text-4xl">Contracts</h1><p className="mt-2 text-sm leading-6 text-muted-foreground">Create and manage booking-based contracts.</p></div><div className="flex items-center gap-3"><div className="rounded-xl border border-border bg-card px-4 py-3 text-sm"><span className="text-muted-foreground">Total: </span><span className="font-semibold text-navy">{items.length}</span></div><Button asChild><Link href="/dashboard/freelancer/contracts/new">Create contract</Link></Button></div></div>
        {error ? <Alert variant="destructive">{error}</Alert> : null}
        {loading ? <div className="space-y-3">{Array.from({length:3}).map((_,i)=><Skeleton key={i} className="h-24 rounded-2xl border border-border" />)}</div> : null}
        {!loading && items.length === 0 ? <Card><CardContent className="py-14 text-center"><p className="font-semibold text-navy">No contracts yet</p><p className="mt-2 text-sm text-muted-foreground">Create a contract from an accepted booking.</p></CardContent></Card> : null}
        {!loading ? <div className="space-y-3">{items.map((c) => (
          <Link key={c.id} href={`/dashboard/freelancer/contracts/${c.id}`} className="block group">
            <Card className="transition-[box-shadow,border-color,transform] group-hover:-translate-y-0.5 group-hover:shadow-md"><CardContent className="p-5"><div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between"><div><div className="flex flex-wrap items-center gap-2"><p className="font-semibold text-navy group-hover:text-primary">{c.title}</p><StatusBadge status={c.status} /></div><p className="mt-1 text-sm text-muted-foreground">{c.contractNumber} · {c.customer.name ?? "Customer"}</p></div><p className="text-sm font-medium text-navy">{money(c.totalAmountCents, c.currency)}</p></div></CardContent></Card>
          </Link>
        ))}</div> : null}
      </div>
    </RequireAuth>
  );
}
