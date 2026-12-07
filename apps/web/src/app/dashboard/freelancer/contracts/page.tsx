"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { RequireAuth } from "@/components/auth/require-auth";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

type Contract = { id: string; contractNumber: string; title: string; status: string; totalAmountCents: number; currency: string; customer: { name: string | null } };

export default function FreelancerContractsPage() {
  const [items, setItems] = useState<Contract[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => { (async () => { try { const r = await fetch("/api/contracts", { cache: "no-store" }); const d = await r.json(); if (!r.ok) throw new Error(d?.message ?? "Failed"); setItems(Array.isArray(d) ? d : []); } catch (e) { setError(e instanceof Error ? e.message : "Failed to load contracts"); } finally { setLoading(false); } })(); }, []);
  return (
    <RequireAuth roles={["FREELANCER", "ADMIN"]}>
      <div className="space-y-6">
        <div className="flex items-end justify-between gap-4"><div><p className="text-electric-blue text-sm font-semibold uppercase tracking-[0.18em]">Freelancer</p><h1 className="text-navy mt-2 text-3xl font-bold tracking-tight">Contracts</h1><p className="text-muted-foreground mt-2 text-sm">Create and manage booking-based contracts.</p></div><Button asChild><Link href="/dashboard/freelancer/contracts/new">Create contract</Link></Button></div>
        {error ? <Alert variant="destructive">{error}</Alert> : null}
        {loading ? <p className="text-muted-foreground text-sm">Loading...</p> : null}
        {!loading && items.length === 0 ? <Card><CardContent className="py-10 text-center text-sm text-muted-foreground">No contracts yet.</CardContent></Card> : null}
        <div className="space-y-3">{items.map((c) => (
          <Link key={c.id} href={`/dashboard/freelancer/contracts/${c.id}`} className="block">
            <Card><CardContent className="p-5"><div className="flex items-center justify-between gap-4"><div><p className="text-navy font-semibold">{c.title}</p><p className="text-muted-foreground text-sm">{c.contractNumber} · {c.status} · {c.customer.name ?? "Customer"}</p></div><p className="text-sm font-medium">{c.currency} {(c.totalAmountCents/100).toFixed(2)}</p></div></CardContent></Card>
          </Link>
        ))}</div>
      </div>
    </RequireAuth>
  );
}
