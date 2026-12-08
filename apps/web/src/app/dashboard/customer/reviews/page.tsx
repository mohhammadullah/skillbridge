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
        <p className="text-sm font-semibold uppercase tracking-[0.18em] text-electric-blue">Customer</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy">My reviews</h1>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">Submit reviews for your completed orders. Eligibility is verified by the server.</p>
      </div>
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      {success ? <Alert>{success}</Alert> : null}
      <Card><CardContent className="p-6 space-y-4">
        <p className="font-semibold text-navy">Submit review</p>
        <div className="grid gap-4 sm:grid-cols-2"><div className="space-y-2"><label className="text-sm font-medium text-navy">Completed order ID (UUID)</label><Input placeholder="Order ID" value={orderId} onChange={(e) => setOrderId(e.target.value)} /></div><div className="space-y-2"><label className="text-sm font-medium text-navy">Rating (1-5)</label><Input placeholder="5" type="number" min={1} max={5} value={rating} onChange={(e) => setRating(e.target.value)} /></div></div>
        <div className="space-y-2"><label className="text-sm font-medium text-navy">Comment (optional)</label><Input placeholder="Share your experience" value={comment} onChange={(e) => setComment(e.target.value)} /></div>
        <Button onClick={() => void submit()} disabled={saving || !orderId.trim()}>{saving ? "Submitting..." : "Submit review"}</Button>
      </CardContent></Card>
      {loading ? <p className="text-sm text-muted-foreground">Loading reviews...</p> : null}
      <div className="space-y-3">
        {items.map((r) => (
          <Card key={r.id}><CardContent className="p-5"><p className="font-semibold text-navy">{r.reviewee.name ?? "Provider"} · {r.rating}/5</p><p className="mt-1 text-xs text-muted-foreground">Order {r.order.orderNumber} · {new Date(r.createdAt).toLocaleString()} · {r.status}</p>{r.comment ? <p className="mt-2 text-sm text-muted-foreground">{r.comment}</p> : null}</CardContent></Card>
        ))}
        {!loading && items.length === 0 ? <Card><CardContent className="py-12 text-center text-sm text-muted-foreground">No reviews submitted yet.</CardContent></Card> : null}
      </div>
    </div>
  );
}
