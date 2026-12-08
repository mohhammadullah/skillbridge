"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

type ProductOrder = { id: string; orderNumber: string; status: string; totalCents: number; currency: string; items?: Array<{ id: string; productTitle: string; quantity: number; lineTotalCents: number }> };
function money(cents:number,currency:string){ try{return new Intl.NumberFormat("en-BD",{style:"currency",currency,maximumFractionDigits:2}).format(cents/100);}catch{return `${currency} ${(cents/100).toFixed(2)}`;} }

export default function ProductOrderDetail() {
  const params = useParams<{ orderId: string }>();
  const orderId = params.orderId;
  const [order, setOrder] = useState<ProductOrder | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = async () => {
    setError(null);
    try {
      const res = await fetch(`/api/product-orders/${encodeURIComponent(orderId)}`, { cache: "no-store" });
      const data = (await res.json()) as ProductOrder | { message?: string };
      if (!res.ok) throw new Error((data as { message?: string }).message ?? "Failed to load order");
      setOrder(data as ProductOrder);
    } catch (e) { setError(e instanceof Error ? e.message : "Failed to load order"); }
  };

  useEffect(() => { void load(); }, [orderId]);

  const pay = async () => {
    setLoading(true); setError(null); setMessage(null);
    try {
      const res = await fetch(`/api/payments/product-orders/${encodeURIComponent(orderId)}/initiate`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({}) });
      const data = (await res.json()) as { checkoutUrl?: string | null; payment?: { status?: string }; message?: string };
      if (!res.ok) throw new Error(data.message ?? "Failed to initiate payment");
      if (data.checkoutUrl) { window.location.href = data.checkoutUrl; return; }
      setMessage(`Payment initiated. Status: ${data.payment?.status ?? "processing"}. Complete payment via gateway/IPN confirmation.`);
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Failed to initiate payment"); } finally { setLoading(false); }
  };

  return (
    <div className="space-y-6">
      <div><p className="text-sm font-semibold uppercase tracking-[0.18em] text-electric-blue">Customer</p><h1 className="mt-2 text-3xl font-bold tracking-tight text-navy">Product order detail</h1></div>
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      {message ? <Alert>{message}</Alert> : null}
      <Card><CardContent className="p-6 space-y-4">
        {!order ? <p className="text-sm text-muted-foreground">Loading...</p> : (
          <>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
              <div><p className="text-lg font-semibold text-navy">{order.orderNumber}</p><p className="mt-1 text-sm text-muted-foreground">Status: <span className="font-medium text-foreground">{order.status}</span></p></div>
              <p className="text-lg font-semibold text-navy">{money(order.totalCents, order.currency)}</p>
            </div>
            {order.items?.length ? <div className="space-y-2 border-t border-border pt-4">{order.items.map((i) => <div key={i.id} className="flex justify-between gap-4 text-sm"><span className="text-muted-foreground">{i.productTitle} × {i.quantity}</span></div>)}</div> : null}
            {order.status === "PENDING_PAYMENT" ? <div className="space-y-3 border-t border-border pt-4"><Button onClick={() => void pay()} disabled={loading}>{loading ? "Redirecting..." : "Pay now"}</Button><p className="text-xs text-muted-foreground">You will be redirected to SSLCommerz. Payment is confirmed only after server-side verification (IPN/validation).</p></div> : null}
          </>
        )}
      </CardContent></Card>
      <Link className="text-sm font-medium text-electric-blue hover:underline" href="/dashboard/customer/product-orders">Back to product orders</Link>
    </div>
  );
}
