"use client";

import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

type Review = { id: string; rating: number; comment: string | null; status: string; createdAt: string; order: { orderNumber: string }; reviewee: { name: string | null } };

export default function CustomerReviewsPage() {
  const [items, setItems] = useState<Review[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [orderId, setOrderId] = useState("");
  const [rating, setRating] = useState("5");
  const [comment, setComment] = useState("");
  const [saving, setSaving] = useState(false);
  const [success, setSuccess] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/reviews/me", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error((data as { message?: string })?.message ?? "Failed to load reviews");
      setItems(((data as { items?: Review[] }).items) ?? []);
    } catch (e) { setError(e instanceof Error ? e.message : "Failed to load reviews"); }
    finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, []);

  const submit = async () => {
    setSaving(true); setError(null); setSuccess(null);
    try {
      const res = await fetch("/api/reviews", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ orderId: orderId.trim(), rating: Number(rating), comment: comment.trim() || undefined }) });
      const data = await res.json();
      if (!res.ok) throw new Error((data as { message?: string })?.message ?? "Failed to submit review");
      setSuccess("Review submitted.");
      setOrderId(""); setComment(""); setRating("5");
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Failed to submit review"); }
    finally { setSaving(false); }
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-electric-blue text-sm font-semibold uppercase tracking-[0.18em]">Trust</p>
        <h1 className="text-navy mt-2 text-3xl font-bold tracking-tight">My Reviews</h1>
        <p className="text-muted-foreground mt-2 text-sm">Submit reviews for your completed orders. Eligibility is verified by the server.</p>
      </div>
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      {success ? <Alert>{success}</Alert> : null}
      <Card><CardContent className="p-5 space-y-3">
        <p className="font-semibold text-navy">Submit review</p>
        <Input placeholder="Completed order ID (UUID)" value={orderId} onChange={(e) => setOrderId(e.target.value)} />
        <Input placeholder="Rating (1-5)" type="number" min={1} max={5} value={rating} onChange={(e) => setRating(e.target.value)} />
        <Input placeholder="Comment (optional)" value={comment} onChange={(e) => setComment(e.target.value)} />
        <Button onClick={() => void submit()} disabled={saving || !orderId.trim()}>{saving ? "Submitting..." : "Submit review"}</Button>
      </CardContent></Card>
      {loading ? <p className="text-muted-foreground text-sm">Loading...</p> : null}
      <div className="space-y-3">
        {items.map((r) => (
          <Card key={r.id}><CardContent className="p-5 flex justify-between gap-4"><div><p className="text-navy font-semibold">{r.reviewee.name ?? "Provider"} · {r.rating}/5</p><p className="text-muted-foreground text-xs mt-1">Order {r.order.orderNumber} · {new Date(r.createdAt).toLocaleString()} · {r.status}</p>{r.comment ? <p className="mt-2 text-sm">{r.comment}</p> : null}</div></CardContent></Card>
        ))}
        {!loading && items.length === 0 ? <Card><CardContent className="py-10 text-center text-sm text-muted-foreground">No reviews submitted yet.</CardContent></Card> : null}
      </div>
    </div>
  );
}
