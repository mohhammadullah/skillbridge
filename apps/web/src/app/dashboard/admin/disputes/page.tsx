"use client";

import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

type Dispute = { id: string; status: string; reason: string; description: string; resolutionNote: string | null; createdAt: string; order: { orderNumber: string } };

function statusClass(status: string): string {
  if (status === "RESOLVED") return "bg-emerald-50 text-emerald-700 border-emerald-100";
  if (status === "REJECTED" || status === "CLOSED") return "bg-slate-100 text-slate-600 border-slate-200";
  if (status === "UNDER_REVIEW") return "bg-amber-50 text-amber-700 border-amber-100";
  return "bg-blue-50 text-electric-blue border-blue-100";
}

export default function AdminDisputesPage() {
  const [items, setItems] = useState<Dispute[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const load = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/disputes/me", { cache: "no-store" });
      const data = await res.json().catch(()=>null);
      if (!res.ok) throw new Error((data as { message?: string } | null)?.message ?? "Failed to load disputes");
      setItems(((data as { items?: Dispute[] } | null)?.items) ?? []);
    } catch (e) { setError(e instanceof Error ? e.message : "Failed to load disputes"); }
    finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, []);

  const act = async (id: string, status: string) => {
    setError(null); setBusyKey(id+status);
    try {
      const res = await fetch(`/api/disputes/${id}/status`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ status, resolutionNote: notes[id] || undefined }) });
      const data = await res.json().catch(()=>null);
      if (!res.ok) { setError((data as { message?: string } | null)?.message ?? "Failed"); return; }
      await load();
    } finally { setBusyKey(null); }
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-electric-blue">Admin</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy sm:text-4xl">Dispute queue</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">Review disputes. Status decisions do not auto-refund or mutate payment ledger; use the verified refund workflow separately.</p>
      </div>
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      {loading ? <div className="space-y-3">{Array.from({length:3}).map((_,i)=><div key={i} className="h-36 animate-pulse rounded-2xl border bg-card" />)}</div> : null}
      {!loading ? <div className="space-y-4">{items.map((d) => (
        <Card key={d.id}><CardContent className="p-5 space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <p className="font-semibold text-navy">Order {d.order.orderNumber}</p>
              <p className="mt-1 text-xs text-muted-foreground">{d.reason} · {new Date(d.createdAt).toLocaleString()}</p>
            </div>
            <span className={`inline-flex w-fit rounded-full border px-2.5 py-1 text-xs font-semibold ${statusClass(d.status)}`}>{d.status.replaceAll("_"," ")}</span>
          </div>
          <div className="rounded-xl bg-slate-50 p-4 text-sm leading-6 text-muted-foreground whitespace-pre-line">{d.description}</div>
          {d.resolutionNote ? <p className="text-sm text-foreground"><span className="font-medium text-navy">Resolution note:</span> {d.resolutionNote}</p> : null}
          <div className="space-y-2 border-t border-border pt-4">
            <label className="text-xs font-medium text-muted-foreground">Resolution/admin note</label>
            <Input placeholder="Add note (optional unless your process requires it)" value={notes[d.id] ?? ""} onChange={(e) => setNotes((p) => ({ ...p, [d.id]: e.target.value }))} />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" disabled={busyKey===d.id+"UNDER_REVIEW"} onClick={() => void act(d.id, "UNDER_REVIEW")}>Under review</Button>
            <Button size="sm" variant="outline" disabled={busyKey===d.id+"AWAITING_CUSTOMER"} onClick={() => void act(d.id, "AWAITING_CUSTOMER")}>Await customer</Button>
            <Button size="sm" variant="outline" disabled={busyKey===d.id+"AWAITING_PROVIDER"} onClick={() => void act(d.id, "AWAITING_PROVIDER")}>Await provider</Button>
            <Button size="sm" disabled={busyKey===d.id+"RESOLVED"} onClick={() => void act(d.id, "RESOLVED")}>Resolve</Button>
            <Button size="sm" variant="outline" disabled={busyKey===d.id+"REJECTED"} onClick={() => void act(d.id, "REJECTED")}>Reject</Button>
            <Button size="sm" variant="outline" disabled={busyKey===d.id+"CLOSED"} onClick={() => void act(d.id, "CLOSED")}>Close</Button>
          </div>
        </CardContent></Card>
      ))}{items.length===0 ? <Card><CardContent className="py-14 text-center"><p className="font-semibold text-navy">No disputes found</p><p className="mt-2 text-sm text-muted-foreground">Disputes will appear here when they are created.</p></CardContent></Card> : null}</div> : null}
    </div>
  );
}
