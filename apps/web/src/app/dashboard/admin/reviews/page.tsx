"use client";

import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { VerifiedTransactionBadge, reviewSourceLabel, type ReviewSourceKind } from "@/components/reviews/verified-transaction-badge";

type Review = { id: string; rating: number; comment: string | null; status: string; createdAt: string; reviewer: { name: string | null }; reviewee: { name: string | null }; order: { orderNumber: string } | null; bookingId: string | null; productOrder: { orderNumber: string } | null; sourceKind?: ReviewSourceKind | null; verifiedTransaction?: boolean | null };

function statusClass(status: string): string {
  if (status === "PUBLISHED") return "bg-emerald-50 text-emerald-700 border-emerald-100";
  if (status === "HIDDEN") return "bg-slate-100 text-slate-600 border-slate-200";
  return "bg-amber-50 text-amber-700 border-amber-100";
}

export default function AdminReviewsPage() {
  const [items, setItems] = useState<Review[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const load = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/reviews/admin", { cache: "no-store" });
      const data = await res.json().catch(()=>null);
      if (!res.ok) throw new Error((data as { message?: string } | null)?.message ?? "Failed to load reviews");
      setItems(((data as { items?: Review[] } | null)?.items) ?? []);
    } catch (e) { setError(e instanceof Error ? e.message : "Failed to load reviews"); }
    finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, []);

  const moderate = async (id: string, status: "PUBLISHED" | "HIDDEN") => {
    setError(null); setBusyId(id+status);
    try {
      const res = await fetch(`/api/reviews/${id}/moderate`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ status }) });
      const data = await res.json().catch(()=>null);
      if (!res.ok) { setError((data as { message?: string } | null)?.message ?? "Failed to moderate review"); return; }
      await load();
    } finally { setBusyId(null); }
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-electric-blue">Admin</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy sm:text-4xl">Review moderation</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">Moderate published reviews. Only admins can change visibility.</p>
      </div>
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      {loading ? <div className="space-y-3">{Array.from({length:3}).map((_,i)=><div key={i} className="h-28 animate-pulse rounded-2xl border bg-card" />)}</div> : null}
      {!loading ? <div className="space-y-3">
        {items.map((r) => (
          <Card key={r.id}><CardContent className="p-5 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-semibold text-navy">{r.reviewer.name ?? "Reviewer"} → {r.reviewee.name ?? "Provider"}</p>
                <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">{r.rating}/5</span>
                <span className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${statusClass(r.status)}`}>{r.status}</span>
                <VerifiedTransactionBadge sourceKind={r.sourceKind} verifiedTransaction={r.verifiedTransaction} />
              </div>
              <p className="mt-1 text-xs text-muted-foreground">{reviewSourceLabel(r)} · {new Date(r.createdAt).toLocaleString()}</p>
              {r.comment ? <p className="mt-3 text-sm leading-6 text-muted-foreground whitespace-pre-line">{r.comment}</p> : <p className="mt-3 text-sm text-muted-foreground">No written comment.</p>}
            </div>
            <div className="flex shrink-0 gap-2">
              {r.status !== "HIDDEN" ? <Button size="sm" variant="outline" disabled={busyId===r.id+"HIDDEN"} onClick={() => void moderate(r.id, "HIDDEN")}>Hide</Button> : null}
              {r.status !== "PUBLISHED" ? <Button size="sm" disabled={busyId===r.id+"PUBLISHED"} onClick={() => void moderate(r.id, "PUBLISHED")}>Publish</Button> : null}
            </div>
          </CardContent></Card>
        ))}
        {items.length === 0 ? <Card><CardContent className="py-14 text-center"><p className="font-semibold text-navy">No reviews found</p><p className="mt-2 text-sm text-muted-foreground">Submitted reviews will appear here for moderation.</p></CardContent></Card> : null}
      </div> : null}
    </div>
  );
}
