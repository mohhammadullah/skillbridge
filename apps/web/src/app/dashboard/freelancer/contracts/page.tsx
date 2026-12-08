"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { RequireAuth } from "@/components/auth/require-auth";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

type Contract = { id: string; contractNumber: string; title: string; status: string; totalAmountCents: number; currency: string; customer: { name: string | null } };
function money(cents:number,currency:string){ try{return new Intl.NumberFormat("en-BD",{style:"currency",currency,maximumFractionDigits:2}).format(cents/100);}catch{return `${currency} ${(cents/100).toFixed(2)}`;} }
function tone(s:string){ if(s==="ACTIVE"||s==="COMPLETED") return "bg-emerald-50 text-emerald-700 border-emerald-100"; if(s==="CANCELLED"||s==="REJECTED") return "bg-slate-100 text-slate-600 border-slate-200"; if(s==="SENT"||s==="PENDING_ACCEPTANCE") return "bg-blue-50 text-electric-blue border-blue-100"; return "bg-amber-50 text-amber-700 border-amber-100"; }

export default function FreelancerContractsPage() {
  const [items, setItems] = useState<Contract[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => { (async () => { try { const r = await fetch("/api/contracts", { cache: "no-store" }); const d = await r.json().catch(()=>null); if (!r.ok) throw new Error((d as {message?:string}|null)?.message ?? "Failed to load contracts"); setItems(Array.isArray(d) ? d : []); } catch (e) { setError(e instanceof Error ? e.message : "Failed to load contracts"); } finally { setLoading(false); } })(); }, []);
  return (
    <RequireAuth roles={["FREELANCER", "ADMIN"]}>
      <div className="space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"><div><p className="text-xs font-semibold uppercase tracking-[0.18em] text-electric-blue">Freelancer</p><h1 className="mt-2 text-3xl font-bold tracking-tight text-navy sm:text-4xl">Contracts</h1><p className="mt-2 text-sm leading-6 text-muted-foreground">Create and manage booking-based contracts.</p></div><div className="flex items-center gap-3"><div className="rounded-xl border border-border bg-white px-4 py-3 text-sm"><span className="text-muted-foreground">Total: </span><span className="font-semibold text-navy">{items.length}</span></div><Button asChild><Link href="/dashboard/freelancer/contracts/new">Create contract</Link></Button></div></div>
        {error ? <Alert variant="destructive">{error}</Alert> : null}
        {loading ? <div className="space-y-3">{Array.from({length:3}).map((_,i)=><div key={i} className="h-24 animate-pulse rounded-2xl border bg-card" />)}</div> : null}
        {!loading && items.length === 0 ? <Card><CardContent className="py-14 text-center"><p className="font-semibold text-navy">No contracts yet</p><p className="mt-2 text-sm text-muted-foreground">Create a contract from an accepted booking.</p></CardContent></Card> : null}
        {!loading ? <div className="space-y-3">{items.map((c) => (
          <Link key={c.id} href={`/dashboard/freelancer/contracts/${c.id}`} className="block group">
            <Card className="transition-all group-hover:-translate-y-0.5 group-hover:shadow-md"><CardContent className="p-5"><div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between"><div><div className="flex flex-wrap items-center gap-2"><p className="font-semibold text-navy group-hover:text-electric-blue">{c.title}</p><span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${tone(c.status)}`}>{c.status.replaceAll("_"," ")}</span></div><p className="mt-1 text-sm text-muted-foreground">{c.contractNumber} · {c.customer.name ?? "Customer"}</p></div><p className="text-sm font-medium text-navy">{money(c.totalAmountCents, c.currency)}</p></div></CardContent></Card>
          </Link>
        ))}</div> : null}
      </div>
    </RequireAuth>
  );
}
