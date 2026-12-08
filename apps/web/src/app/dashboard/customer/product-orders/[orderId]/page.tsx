"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

type ProductOrder = { id: string; orderNumber: string; status: string; totalCents: number; currency: string; items?: Array<{ id: string; productTitle: string; quantity: number; lineTotalCents: number }> };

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
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load order");
    }
  };

  useEffect(() => { void load(); }, [orderId]);

  const pay = async () => {
    setLoading(true); setError(null); setMessage(null);
    try {
      const res = await fetch(`/api/payments/product-orders/${encodeURIComponent(orderId)}/initiate`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({}) });
      const data = (await res.json()) as { checkoutUrl?: string | null; payment?: { status?: string }; message?: string };
      if (!res.ok) throw new Error(data.message ?? "Failed to initiate payment");
      if (data.checkoutUrl) {
        window.location.href = data.checkoutUrl;
        return;
      }
      setMessage(`Payment initiated. Status: ${data.payment?.status ?? "processing"}. Complete payment via gateway/IPN confirmation.`);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to initiate payment");
    } finally { setLoading(false); }
  };

  return (
    <div className="space-y-4">
      <h1 className="text-navy text-2xl font-bold">Product Order Detail</h1>
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      {message ? <Alert>{message}</Alert> : null}
      <Card><CardContent className="p-5 space-y-3">
        {!order ? <p className="text-sm text-muted-foreground">Loading...</p> : (
          <>
            <p className="font-semibold">{order.orderNumber}</p>
            <p className="text-sm">Status: <span className="font-medium">{order.status}</span></p>
            <p className="text-sm">Total: {(order.totalCents / 100).toFixed(2)} {order.currency}</p>
            {order.items?.length ? <div className="text-sm text-muted-foreground">{order.items.map((i) => <div key={i.id}>{i.productTitle} x{i.quantity}</div>)}</div> : null}
            {order.status === "PENDING_PAYMENT" ? <Button onClick={() => void pay()} disabled={loading}>{loading ? "Redirecting..." : "Pay now"}</Button> : null}
            {order.status === "PENDING_PAYMENT" ? <p className="text-xs text-muted-foreground">You will be redirected to SSLCommerz. Payment is confirmed only after server-side verification (IPN/validation).</p> : null}
          </>
        )}
      </CardContent></Card>
      <Link className="text-electric-blue underline text-sm" href="/dashboard/customer/product-orders">Back</Link>
    </div>
  );
}
