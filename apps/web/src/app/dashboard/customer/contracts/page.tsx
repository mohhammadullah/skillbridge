"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { RequireAuth } from "@/components/auth/require-auth";
import { Alert } from "@/components/ui/alert";
import { Card, CardContent } from "@/components/ui/card";

type Contract = { id: string; contractNumber: string; title: string; status: string; totalAmountCents: number; currency: string; startAt: string; dueAt: string; freelancer: { name: string | null } };
function money(cents:number,currency:string){ try{return new Intl.NumberFormat("en-BD",{style:"currency",currency,maximumFractionDigits:2}).format(cents/100);}catch{return `${currency} ${(cents/100).toFixed(2)}`;} }

export default function CustomerContractsPage() {
  const [items, setItems] = useState<Contract[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => { (async () => { try { const r = await fetch("/api/contracts", { cache: "no-store" }); const d = await r.json(); if (!r.ok) throw new Error(d?.message ?? "Failed"); setItems(Array.isArray(d) ? d : []); } catch (e) { setError(e instanceof Error ? e.message : "Failed to load contracts"); } finally { setLoading(false); } })(); }, []);
  return (
    <RequireAuth roles={["CUSTOMER", "ADMIN"]}>
      <div className="space-y-6">
        <div><p className="text-sm font-semibold uppercase tracking-[0.18em] text-electric-blue">Customer</p><h1 className="mt-2 text-3xl font-bold tracking-tight text-navy">Contracts</h1><p className="mt-2 text-sm leading-6 text-muted-foreground">Review, accept, and manage contract status.</p></div>
        {error ? <Alert variant="destructive">{error}</Alert> : null}
        {loading ? <p className="text-sm text-muted-foreground">Loading contracts...</p> : null}
        {!loading && items.length === 0 ? <Card><CardContent className="py-12 text-center text-sm text-muted-foreground">No contracts yet.</CardContent></Card> : null}
        <div className="space-y-3">{items.map((c) => (<Link key={c.id} href={`/dashboard/customer/contracts/${c.id}`} className="block group"><Card className="transition-shadow group-hover:shadow-md"><CardContent className="p-5 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"><div><p className="font-semibold text-navy group-hover:text-electric-blue">{c.title}</p><p className="mt-1 text-sm text-muted-foreground">{c.contractNumber} · {money(c.totalAmountCents, c.currency)} · {c.freelancer.name ?? "Freelancer"}</p></div><span className="inline-flex w-fit rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground">{c.status}</span></CardContent></Card></Link>))}</div>
      </div>
    </RequireAuth>
  );
}
