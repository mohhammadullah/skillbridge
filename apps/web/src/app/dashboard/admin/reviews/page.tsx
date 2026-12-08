"use client";

import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

type Review = { id: string; rating: number; comment: string | null; status: string; createdAt: string; reviewer: { name: string | null }; reviewee: { name: string | null }; order: { orderNumber: string } };

export default function AdminReviewsPage() {
  const [items, setItems] = useState<Review[]>([]);
  const [error, setError] = useState<string | null>(null);
  const load = async () => {
    try {
      const res = await fetch("/api/reviews/admin", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error((data as { message?: string })?.message ?? "Failed to load reviews");
      setItems(((data as { items?: Review[] }).items) ?? []);
    } catch (e) { setError(e instanceof Error ? e.message : "Failed to load reviews"); }
  };
  useEffect(() => { void load(); }, []);

  const moderate = async (id: string, status: "PUBLISHED" | "HIDDEN") => {
    setError(null);
    const res = await fetch(`/api/reviews/${id}/moderate`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ status }) });
    const data = await res.json();
    if (!res.ok) { setError((data as { message?: string })?.message ?? "Failed to moderate review"); return; }
    await load();
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm font-semibold uppercase tracking-[0.18em] text-electric-blue">Admin</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy">Review moderation</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">Moderate published reviews. Only admins can change visibility.</p>
      </div>
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      <div className="space-y-3">
        {items.map((r) => (
          <Card key={r.id}><CardContent className="p-5 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between"><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><p className="font-semibold text-navy">{r.reviewer.name ?? "Reviewer"} → {r.reviewee.name ?? "Provider"}</p><span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">{r.rating}/5</span><span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">{r.status}</span></div><p className="mt-1 text-xs text-muted-foreground">Order {r.order.orderNumber} · {new Date(r.createdAt).toLocaleString()}</p>{r.comment ? <p className="mt-2 text-sm leading-6 text-muted-foreground whitespace-pre-line">{r.comment}</p> : null}</div><div className="flex gap-2 shrink-0">{r.status !== "HIDDEN" ? <Button size="sm" variant="outline" onClick={() => void moderate(r.id, "HIDDEN")}>Hide</Button> : null}{r.status !== "PUBLISHED" ? <Button size="sm" onClick={() => void moderate(r.id, "PUBLISHED")}>Publish</Button> : null}</div></CardContent></Card>
        ))}
        {items.length === 0 ? <Card><CardContent className="py-12 text-center text-sm text-muted-foreground">No reviews found.</CardContent></Card> : null}
      </div>
    </div>
  );
}
