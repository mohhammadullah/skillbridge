"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog } from "@/components/ui/dialog";

type Order = {
  id: string; orderNumber: string; status: string; totalCents: number; currency: string;
  shippingName?: string | null; shippingPhone?: string | null; shippingAddressLine1?: string | null; shippingCity?: string | null; shippingCountry?: string | null;
  trackingCarrier?: string | null; trackingNumber?: string | null; createdAt?: string; shippedAt?: string | null; deliveredAt?: string | null; cancelledAt?: string | null;
  customer?: { id: string; name: string | null } | null;
  items?: Array<{ id: string; productTitle: string; quantity: number; unitPriceCents: number; lineTotalCents: number }>;
};

const ALLOWED: Record<string, string[]> = {
  PENDING_PAYMENT: ["CANCELLED"],
  PAYMENT_PENDING: ["CANCELLED"],
  PAID: ["PROCESSING"],
  PROCESSING: ["SHIPPED", "CANCELLED"],
  SHIPPED: ["DELIVERED"],
  DELIVERED: [],
  CANCELLED: [],
  REFUND_REQUESTED: [],
  REFUNDED: [],
};

function money(cents: number, currency: string) {
  try { return new Intl.NumberFormat("en-BD", { style: "currency", currency, maximumFractionDigits: 2 }).format(cents / 100); }
  catch { return `${currency} ${(cents / 100).toFixed(2)}`; }
}

export default function SellerOrderDetailPage() {
  const params = useParams<{ orderId: string }>();
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [carrier, setCarrier] = useState("");
  const [tracking, setTracking] = useState("");

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const r = await fetch(`/api/product-orders/${encodeURIComponent(params.orderId)}`, { cache: "no-store" });
      const d = await r.json().catch(() => null);
      if (!r.ok) throw new Error((d as { message?: string } | null)?.message ?? "Failed to load order");
      setOrder(d as Order);
      setCarrier(((d as Order).trackingCarrier ?? "") as string);
      setTracking(((d as Order).trackingNumber ?? "") as string);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load order");
    } finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, [params.orderId]);

  const act = async (status: string) => {
    setBusy(status); setError(null); setNotice(null);
    try {
      const r = await fetch(`/api/seller/orders/${encodeURIComponent(params.orderId)}/status`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ status, trackingCarrier: carrier.trim() || undefined, trackingNumber: tracking.trim() || undefined }),
      });
      const d = await r.json().catch(() => null);
      if (!r.ok) throw new Error((d as { message?: string } | null)?.message ?? "Action failed");
      setOrder(d as Order);
      setNotice(`Order status updated to ${status.replaceAll("_", " ")}.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Action failed");
    } finally { setBusy(null); }
  };

  const allowed = order ? (ALLOWED[order.status] ?? []) : [];

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Seller</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy sm:text-4xl">Order detail</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">Review items, buyer and delivery details, then update fulfillment status.</p>
      </div>
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      {notice ? <Alert>{notice}</Alert> : null}
      {loading ? <Skeleton className="h-40 rounded-2xl border border-border" /> : null}
      {order ? (
        <>
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <CardTitle as="h2" className="text-lg">{order.orderNumber}</CardTitle>
                  <CardDescription className="mt-1">
                    {order.status.replaceAll("_", " ")} · {money(order.totalCents, order.currency)}
                    {order.customer?.name ? ` · Buyer: ${order.customer.name}` : ""}
                    {order.createdAt ? ` · ${new Date(order.createdAt).toLocaleString()}` : ""}
                  </CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                {order.items?.length ? order.items.map((i) => (
                  <div key={i.id} className="flex items-center justify-between gap-4 rounded-lg bg-muted/50 px-3 py-2 text-sm">
                    <span className="text-foreground">{i.productTitle} <span className="text-muted-foreground">× {i.quantity}</span></span>
                    <span className="font-medium text-navy">{money(i.lineTotalCents, order.currency)}</span>
                  </div>
                )) : <p className="text-sm text-muted-foreground">No item details available.</p>}
              </div>
              <div className="grid gap-3 border-t border-border pt-4 text-sm sm:grid-cols-2">
                <div><p className="font-medium text-navy">Ship to</p><p className="mt-1 text-muted-foreground">{order.shippingName ?? "—"}<br />{order.shippingAddressLine1 ?? "—"}<br />{order.shippingCity ?? ""} {order.shippingCountry ?? ""}</p></div>
                <div><p className="font-medium text-navy">Contact</p><p className="mt-1 text-muted-foreground">{order.shippingPhone ?? "—"}</p><p className="mt-2 font-medium text-navy">Tracking</p><p className="mt-1 text-muted-foreground">{order.trackingCarrier ?? "—"}{order.trackingNumber ? ` · ${order.trackingNumber}` : ""}</p></div>
              </div>
              {allowed.length > 0 ? (
                <div className="space-y-3 border-t border-border pt-4">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-2"><Label htmlFor="so-carrier">Tracking carrier (optional)</Label><Input id="so-carrier" value={carrier} onChange={(e) => setCarrier(e.target.value)} placeholder="e.g. Pathao" /></div>
                    <div className="space-y-2"><Label htmlFor="so-tracking">Tracking number (optional)</Label><Input id="so-tracking" value={tracking} onChange={(e) => setTracking(e.target.value)} placeholder="Tracking number" /></div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {allowed.map((s) => (
                      <Button key={s} size="sm" variant={s === "CANCELLED" ? "outline" : "primary"} disabled={busy === s} onClick={() => (s === "CANCELLED" ? setConfirmCancel(true) : void act(s))}>
                        {busy === s ? "Updating..." : s === "PROCESSING" ? "Mark processing" : s === "SHIPPED" ? "Mark shipped" : s === "DELIVERED" ? "Mark delivered" : "Cancel order"}
                      </Button>
                    ))}
                  </div>
                </div>
              ) : <p className="border-t border-border pt-4 text-sm text-muted-foreground">No further fulfillment actions are available for this order status.</p>}
            </CardContent>
          </Card>
          <Link className="inline-flex text-sm font-medium text-primary hover:underline" href="/dashboard/seller/orders">Back to seller orders</Link>
        </>
      ) : null}
      <Dialog open={confirmCancel} onClose={() => setConfirmCancel(false)} title="Cancel this order?" description="Stock will be restored." confirmLabel="Cancel order" confirmVariant="danger" onConfirm={() => { setConfirmCancel(false); void act("CANCELLED"); }} />
    </div>
  );
}
