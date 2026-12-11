"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";

type ProductOrder = { id: string; orderNumber: string; status: string; totalCents: number; currency: string; createdAt?: string; items?: Array<{ id: string; productTitle: string; quantity: number; lineTotalCents: number; unitPriceCents?: number }> };
function money(cents:number,currency:string){ try{return new Intl.NumberFormat("en-BD",{style:"currency",currency,maximumFractionDigits:2}).format(cents/100);}catch{return `${currency} ${(cents/100).toFixed(2)}`;} }
function tone(s:string){ if(s==="DELIVERED"||s==="COMPLETED") return "bg-emerald-50 text-emerald-700 border-emerald-100"; if(s==="CANCELLED") return "bg-slate-100 text-slate-600 border-slate-200"; if(s==="PAID"||s==="PROCESSING"||s==="SHIPPED") return "bg-blue-50 text-electric-blue border-blue-100"; return "bg-amber-50 text-amber-700 border-amber-100"; }

export default function ProductOrderDetail() {
  const params = useParams<{ orderId: string }>();
  const orderId = params.orderId;
  const [order, setOrder] = useState<ProductOrder | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingPage, setLoadingPage] = useState(true);
  const [reviewed, setReviewed] = useState(false);

  const load = async () => {
    setError(null); setLoadingPage(true);
    try {
      const res = await fetch(`/api/product-orders/${encodeURIComponent(orderId)}`, { cache: "no-store" });
      const data = (await res.json().catch(()=>null)) as ProductOrder | { message?: string } | null;
      if (!res.ok) throw new Error((data as { message?: string } | null)?.message ?? "Failed to load order");
      setOrder(data as ProductOrder);
      if ((data as ProductOrder).status === "DELIVERED") {
        const revRes = await fetch("/api/reviews/me?limit=50", { cache: "no-store" }).catch(() => null);
        const revData = revRes ? (await revRes.json().catch(() => null)) as { items?: Array<{ productOrderId?: string | null }> } | null : null;
        setReviewed((revData?.items ?? []).some((r) => r.productOrderId === orderId));
      }
    } catch (e) { setError(e instanceof Error ? e.message : "Failed to load order"); } finally { setLoadingPage(false); }
  };

  useEffect(() => { void load(); }, [orderId]);

  const pay = async () => {
    setLoading(true); setError(null); setMessage(null);
    try {
      const res = await fetch(`/api/payments/product-orders/${encodeURIComponent(orderId)}/initiate`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({}) });
      const data = (await res.json().catch(()=>null)) as { checkoutUrl?: string | null; payment?: { status?: string }; message?: string } | null;
      if (!res.ok) throw new Error(data?.message ?? "Failed to initiate payment");
      if (data?.checkoutUrl) { window.location.href = data.checkoutUrl; return; }
      setMessage(`Payment initiated. Status: ${data?.payment?.status ?? "processing"}. Complete payment via gateway/IPN confirmation.`);
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Failed to initiate payment"); } finally { setLoading(false); }
  };

  const cancel = async () => {
    if (!confirm("Cancel this order? Your items will return to stock.")) return;
    setLoading(true); setError(null); setMessage(null);
    try {
      const res = await fetch(`/api/product-orders/${encodeURIComponent(orderId)}/cancel`, { method: "POST" });
      const data = await res.json().catch(() => null) as { message?: string } | null;
      if (!res.ok) throw new Error(data?.message ?? "Failed to cancel order");
      setMessage("Order cancelled. Items have been returned to stock.");
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Failed to cancel order"); } finally { setLoading(false); }
  };

  return (
    <div className="space-y-6">
      <div><p className="text-xs font-semibold uppercase tracking-[0.18em] text-electric-blue">Customer</p><h1 className="mt-2 text-3xl font-bold tracking-tight text-navy sm:text-4xl">Product order detail</h1><p className="mt-2 text-sm leading-6 text-muted-foreground">Review items, status, and payment state for this product order.</p></div>
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      {message ? <Alert>{message}</Alert> : null}
      {loadingPage ? <div className="h-40 animate-pulse rounded-2xl border bg-card" /> : null}
      {order ? <Card><CardHeader><div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between"><div><div className="flex flex-wrap items-center gap-2"><CardTitle className="text-xl">{order.orderNumber}</CardTitle><span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${tone(order.status)}`}>{order.status.replaceAll("_"," ")}</span></div><CardDescription className="mt-2">Product order details from your account.</CardDescription></div><p className="text-lg font-semibold text-navy">{money(order.totalCents, order.currency)}</p></div></CardHeader><CardContent className="space-y-4">
        {order.items?.length ? <div className="space-y-2 border-t border-border pt-4">{order.items.map((i) => <div key={i.id} className="flex items-center justify-between gap-4 rounded-lg bg-slate-50/70 px-3 py-2 text-sm"><span className="text-foreground">{i.productTitle} <span className="text-muted-foreground">× {i.quantity}</span></span><span className="font-medium text-navy">{money(i.lineTotalCents, order.currency)}</span></div>)}</div> : <p className="text-sm text-muted-foreground border-t border-border pt-4">No item details available.</p>}
        {order.status === "PENDING_PAYMENT" || order.status === "PAYMENT_PENDING" ? <div className="space-y-3 border-t border-border pt-4"><div className="flex flex-wrap gap-2">{order.status === "PENDING_PAYMENT" ? <Button onClick={() => void pay()} disabled={loading}>{loading ? "Redirecting..." : "Pay now"}</Button> : null}<Button variant="outline" onClick={() => void cancel()} disabled={loading}>Cancel order</Button></div><p className="text-xs leading-5 text-muted-foreground">You will be redirected to secure checkout. Payment is confirmed only after server-side verification.</p></div> : null}
        {order.status === "DELIVERED" ? <div className="flex flex-wrap items-center gap-3 border-t border-border pt-4">{reviewed ? <span className="rounded-full bg-emerald-50 border border-emerald-100 px-2.5 py-1 text-xs font-semibold text-emerald-700">Reviewed</span> : <Button variant="outline" asChild><Link href={`/dashboard/customer/reviews?productOrderId=${encodeURIComponent(order.id)}`}>Review this order</Link></Button>}<p className="text-xs text-muted-foreground">Reviews appear on the product page and the seller profile.</p></div> : null}
      </CardContent></Card> : null}
      <Link className="inline-flex text-sm font-medium text-electric-blue hover:underline" href="/dashboard/customer/product-orders">Back to product orders</Link>
    </div>
  );
}
