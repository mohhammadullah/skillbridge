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
      <div><p className="text-sm font-semibold uppercase tracking-[0.18em] text-electric-blue">Admin</p><h1 className="mt-2 text-3xl font-bold tracking-tight text-navy">Dispute queue</h1><p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">Review disputes. Decisions do NOT auto-refund or mutate payment ledger; use the verified refund workflow separately.</p></div>
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      <div className="space-y-3">{items.map((d) => (
        <Card key={d.id}><CardContent className="p-5 space-y-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
            <div><p className="font-semibold text-navy">Order {d.order.orderNumber}</p><p className="mt-1 text-xs text-muted-foreground">{d.reason} · {new Date(d.createdAt).toLocaleString()}</p></div>
            <span className="inline-flex w-fit rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground">{d.status}</span>
          </div>
          <p className="text-sm leading-6 text-muted-foreground whitespace-pre-line">{d.description}</p>
          {d.resolutionNote ? <p className="text-sm text-foreground"><span className="font-medium">Resolution:</span> {d.resolutionNote}</p> : null}
          <div className="space-y-2 border-t border-border pt-4"><label className="text-xs text-muted-foreground">Resolution/admin note</label><Input placeholder="Add note (optional unless your process requires it)" value={notes[d.id] ?? ""} onChange={(e) => setNotes((p) => ({ ...p, [d.id]: e.target.value }))} /></div>
          <div className="flex gap-2 flex-wrap">
            <Button size="sm" variant="outline" onClick={() => void act(d.id, "UNDER_REVIEW")}>Under review</Button>
            <Button size="sm" variant="outline" onClick={() => void act(d.id, "AWAITING_CUSTOMER")}>Await customer</Button>
            <Button size="sm" variant="outline" onClick={() => void act(d.id, "AWAITING_PROVIDER")}>Await provider</Button>
            <Button size="sm" onClick={() => void act(d.id, "RESOLVED")}>Resolve</Button>
            <Button size="sm" variant="outline" onClick={() => void act(d.id, "REJECTED")}>Reject</Button>
            <Button size="sm" variant="outline" onClick={() => void act(d.id, "CLOSED")}>Close</Button>
          </div>
        </CardContent></Card>
      ))}{items.length===0 ? <Card><CardContent className="py-12 text-center text-sm text-muted-foreground">No disputes found.</CardContent></Card> : null}</div>
    </div>
  );
}
