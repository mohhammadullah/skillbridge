"use client";

import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

type Dispute = { id: string; status: string; reason: string; description: string; resolutionNote: string | null; createdAt: string; order: { orderNumber: string } }; 

export default function AdminDisputesPage() {
  const [items, setItems] = useState<Dispute[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const load = async () => {
    try {
      const res = await fetch("/api/disputes/me", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error((data as { message?: string })?.message ?? "Failed to load disputes");
      setItems(((data as { items?: Dispute[] }).items) ?? []);
    } catch (e) { setError(e instanceof Error ? e.message : "Failed to load disputes"); }
  };
  useEffect(() => { void load(); }, []);

  const act = async (id: string, status: string) => {
    setError(null);
    const res = await fetch(`/api/disputes/${id}/status`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ status, resolutionNote: notes[id] || undefined }) });
    const data = await res.json();
    if (!res.ok) { setError((data as { message?: string })?.message ?? "Failed"); return; }
    await load();
  };

  return (
    <div className="space-y-6">
      <div><p className="text-electric-blue text-sm font-semibold uppercase tracking-[0.18em]">Admin</p><h1 className="text-navy mt-2 text-3xl font-bold tracking-tight">Dispute Queue</h1><p className="text-muted-foreground mt-2 text-sm">Review disputes. Decisions do NOT auto-refund or mutate payment ledger; use verified Phase 8 refund workflow separately.</p></div>
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      <div className="space-y-3">{items.map((d) => (
        <Card key={d.id}><CardContent className="p-5 space-y-3"><div><p className="text-navy font-semibold">Order {d.order.orderNumber} Â· {d.status}</p><p className="text-muted-foreground text-xs mt-1">{d.reason} Â· {new Date(d.createdAt).toLocaleString()}</p><p className="text-sm mt-2">{d.description}</p>{d.resolutionNote ? <p className="text-sm mt-2 text-slate-600">Resolution: {d.resolutionNote}</p> : null}</div>
          <Input placeholder="Resolution/admin note" value={notes[d.id] ?? ""} onChange={(e) => setNotes((p) => ({ ...p, [d.id]: e.target.value }))} />
          <div className="flex gap-2 flex-wrap">
            <Button size="sm" variant="outline" onClick={() => void act(d.id, "UNDER_REVIEW")}>Under review</Button>
            <Button size="sm" variant="outline" onClick={() => void act(d.id, "AWAITING_CUSTOMER")}>Await customer</Button>
            <Button size="sm" variant="outline" onClick={() => void act(d.id, "AWAITING_PROVIDER")}>Await provider</Button>
            <Button size="sm" onClick={() => void act(d.id, "RESOLVED")}>Resolve</Button>
            <Button size="sm" variant="outline" onClick={() => void act(d.id, "REJECTED")}>Reject</Button>
            <Button size="sm" variant="outline" onClick={() => void act(d.id, "CLOSED")}>Close</Button>
          </div>
        </CardContent></Card>
      ))}{items.length===0 ? <Card><CardContent className="py-10 text-center text-sm text-muted-foreground">No disputes found.</CardContent></Card> : null}</div>
    </div>
  );
}

