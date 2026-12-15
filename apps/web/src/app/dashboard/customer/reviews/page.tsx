"use client";

import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { VerifiedTransactionBadge, reviewSourceLabel, type ReviewSourceKind } from "@/components/reviews/verified-transaction-badge";

type Review = { id: string; rating: number; comment: string | null; status: string; createdAt: string; order: { orderNumber: string } | null; bookingId: string | null; productOrder: { orderNumber: string } | null; sourceKind?: ReviewSourceKind | null; verifiedTransaction?: boolean | null; reviewee: { name: string | null } };

function statusTone(status: string) {
  if (status === "PUBLISHED") return "bg-emerald-50 text-emerald-700 border-emerald-100";
  if (status === "HIDDEN") return "bg-muted text-muted-foreground border-border";
  return "bg-amber-50 text-amber-700 border-amber-100";
}

export default function CustomerReviewsPage() {
  const [items, setItems] = useState<Review[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [orderId, setOrderId] = useState("");
  const [bookingId, setBookingId] = useState("");
  const [productOrderId, setProductOrderId] = useState("");
  const [rating, setRating] = useState("5");
  const [comment, setComment] = useState("");
  const [saving, setSaving] = useState(false);
  const [success, setSuccess] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/reviews/me", { cache: "no-store" });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error((data as { message?: string } | null)?.message ?? "Failed to load reviews");
      setItems((((data as { items?: Review[] } | null)?.items) ?? []));
    } catch (e) { setError(e instanceof Error ? e.message : "Failed to load reviews"); }
    finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, []);
  useEffect(() => { const params = new URLSearchParams(window.location.search); const bid = params.get("bookingId"); if (bid) setBookingId(bid); const pid = params.get("productOrderId"); if (pid) setProductOrderId(pid); }, []);
  const productMode = productOrderId.trim().length > 0;
  const bookingMode = !productMode && bookingId.trim().length > 0;

  const submit = async () => {
    setSaving(true); setError(null); setSuccess(null);
    try {
      const source = productMode ? { productOrderId: productOrderId.trim() } : bookingMode ? { bookingId: bookingId.trim() } : { orderId: orderId.trim() };
      const res = await fetch("/api/reviews", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...source, rating: Number(rating), comment: comment.trim() || undefined }) });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error((data as { message?: string } | null)?.message ?? "Failed to submit review");
      setSuccess("Review submitted.");
      setOrderId(""); setBookingId(""); setProductOrderId(""); setComment(""); setRating("5");
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Failed to submit review"); }
    finally { setSaving(false); }
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Customer</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy sm:text-4xl">My reviews</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">Submit reviews for completed orders, completed service bookings, and delivered product orders. Eligibility and ownership are verified by the server.</p>
      </div>
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      {success ? <Alert>{success}</Alert> : null}

      <Card>
        <CardHeader><CardTitle as="h2" className="text-lg">Submit a review</CardTitle><CardDescription>{productMode ? "Reviewing the delivered product order below. Only delivered product orders can be reviewed." : bookingMode ? "Reviewing the completed service booking below. Only completed bookings can be reviewed." : "Use the completed order ID from your order details, or open a completed booking or delivered product order to review it."}</CardDescription></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            {productMode ? (
              <div className="space-y-2"><label className="text-sm font-medium text-navy">Product order</label><p className="text-sm text-muted-foreground break-all">{productOrderId}<span className="ml-2 text-xs">(delivered product order)</span></p></div>
            ) : bookingMode ? (
              <div className="space-y-2"><label className="text-sm font-medium text-navy">Service booking</label><p className="text-sm text-muted-foreground break-all">{bookingId}<span className="ml-2 text-xs">(completed booking)</span></p></div>
            ) : (
              <div className="space-y-2"><label className="text-sm font-medium text-navy">Completed order ID (UUID)</label><Input placeholder="Order ID" value={orderId} onChange={(e) => setOrderId(e.target.value)} /></div>
            )}
            <div className="space-y-2"><label className="text-sm font-medium text-navy">Rating (1-5)</label><Input placeholder="5" type="number" min={1} max={5} value={rating} onChange={(e) => setRating(e.target.value)} /></div>
          </div>
          <div className="space-y-2"><label className="text-sm font-medium text-navy">Comment (optional)</label><Input placeholder="Share your experience" value={comment} onChange={(e) => setComment(e.target.value)} /></div>
          <Button onClick={() => void submit()} disabled={saving || (!bookingMode && !productMode && !orderId.trim())}>{saving ? "Submitting..." : "Submit review"}</Button>
        </CardContent>
      </Card>

      <div className="space-y-3">
        <h2 className="text-xl font-semibold text-navy">Submitted reviews</h2>
        {loading ? <div className="space-y-3">{Array.from({length:3}).map((_,i)=><Skeleton key={i} className="h-24 rounded-2xl border border-border" />)}</div> : null}
        {!loading && items.length === 0 ? <Card><CardContent className="py-14 text-center"><p className="font-semibold text-navy">No reviews submitted yet</p><p className="mt-2 text-sm text-muted-foreground">Your submitted reviews will appear here.</p></CardContent></Card> : null}
        {items.map((r) => (
          <Card key={r.id}><CardContent className="p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <div className="flex flex-wrap items-center gap-2"><p className="font-semibold text-navy">{r.reviewee.name ?? "Provider"}</p><span className="rounded-full bg-muted px-2.5 py-1 text-xs font-semibold text-foreground">{r.rating}/5</span><span className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${statusTone(r.status)}`}>{r.status}</span><VerifiedTransactionBadge sourceKind={r.sourceKind} verifiedTransaction={r.verifiedTransaction} /></div>
                <p className="mt-1 text-xs text-muted-foreground">{reviewSourceLabel(r)} · {new Date(r.createdAt).toLocaleString()}</p>
              </div>
            </div>
            {r.comment ? <p className="mt-3 text-sm leading-6 text-muted-foreground whitespace-pre-line">{r.comment}</p> : <p className="mt-3 text-sm text-muted-foreground">No written comment.</p>}
          </CardContent></Card>
        ))}
      </div>
    </div>
  );
}
