"use client";

import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { StatusBadge } from "@/components/ui/status-badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Dialog } from "@/components/ui/dialog";

type Payment = {
  id: string; status: string; amountCents: number; currency: string; provider: string; isTestMode?: boolean; createdAt: string; paidAt: string | null;
  order?: { id: string; orderNumber: string; status: string; contract: { title: string } } | null;
  productOrder?: { id: string; orderNumber: string; status: string } | null;
  appointmentBooking?: { id: string; bookingNumber: string; status: string; service: { title: string } } | null;
  booking?: { id: string; status: string } | null;
  refunds: Array<{ id: string; amountCents: number; status: string }>;
};
type Refund = { id: string; amountCents: number; currency: string; status: string; reason: string | null; createdAt: string; payment: { id: string; status: string; orderId: string | null; productOrderId: string | null; appointmentBookingId: string | null } };

function money(cents: number, currency: string) { return `${currency} ${(cents / 100).toFixed(2)}`; }
function title(p: Payment) { return p.order?.contract.title ?? p.productOrder?.orderNumber ?? p.appointmentBooking?.service?.title ?? (p.booking ? "Service booking" : "Payment"); }
function ref(p: Payment) { return p.order?.orderNumber ?? p.productOrder?.orderNumber ?? p.appointmentBooking?.bookingNumber ?? (p.booking ? `Booking ${p.booking.id.slice(0, 8)}` : p.id); }

export default function CustomerPaymentsPage() {
  const [items, setItems] = useState<Payment[]>([]);
  const [refunds, setRefunds] = useState<Refund[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [amount, setAmount] = useState<Record<string, string>>({});
  const [reason, setReason] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [pendingRefund, setPendingRefund] = useState<{ payment: Payment; cents: number } | null>(null);

  async function load() {
    setLoading(true); setError(null);
    try {
      const [pRes, rRes] = await Promise.all([fetch("/api/payments/me", { cache: "no-store" }), fetch("/api/payments/refunds/me", { cache: "no-store" })]);
      const pData = await pRes.json().catch(() => null); const rData = await rRes.json().catch(() => null);
      if (!pRes.ok) throw new Error((pData as { message?: string } | null)?.message ?? "Failed to load payments");
      if (!rRes.ok) throw new Error((rData as { message?: string } | null)?.message ?? "Failed to load refunds");
      setItems(Array.isArray(pData) ? (pData as Payment[]) : []);
      setRefunds(Array.isArray(rData) ? (rData as Refund[]) : []);
    } catch (e) { setError(e instanceof Error ? e.message : "Failed to load"); } finally { setLoading(false); }
  }
  useEffect(() => { void load(); }, []);

  function requestRefund(payment: Payment) {
    const cents = Number(amount[payment.id] ?? "");
    if (!Number.isInteger(cents) || cents <= 0) { setError("Enter a valid refund amount in minor units (e.g. 1000 = 10.00)."); return; }
    setPendingRefund({ payment, cents });
  }

  async function doRequestRefund(payment: Payment, cents: number) {
    setBusy(payment.id); setError(null);
    try {
      const res = await fetch(`/api/payments/${encodeURIComponent(payment.id)}/refunds`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ amountCents: cents, reason: reason[payment.id] || undefined }) });
      const data = await res.json().catch(() => null) as { message?: string } | null;
      if (!res.ok) throw new Error(data?.message ?? "Refund request failed");
      setAmount((s) => ({ ...s, [payment.id]: "" })); setReason((s) => ({ ...s, [payment.id]: "" }));
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Refund request failed"); } finally { setBusy(null); }
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Customer finance</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy sm:text-4xl">Payments</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">Your payment history across orders, product orders, and appointments. Refund requests are subject to backend eligibility and admin review.</p>
      </div>
      {error ? <Alert variant="destructive">{error}</Alert> : null}

      <div className="grid gap-4 sm:grid-cols-3">
        <Card><CardContent className="p-5"><p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Payments</p><p className="mt-2 text-2xl font-bold text-navy">{items.length}</p></CardContent></Card>
        <Card><CardContent className="p-5"><p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Succeeded</p><p className="mt-2 text-2xl font-bold text-navy">{items.filter((p)=>p.status==="SUCCEEDED").length}</p></CardContent></Card>
        <Card><CardContent className="p-5"><p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Refund requests</p><p className="mt-2 text-2xl font-bold text-navy">{refunds.length}</p></CardContent></Card>
      </div>

      <div className="space-y-3">
        <div className="flex items-end justify-between gap-4"><div><h2 className="text-xl font-semibold text-navy">Payment history</h2><p className="mt-1 text-sm text-muted-foreground">Backend records only.</p></div></div>
        {loading ? <div className="space-y-3">{Array.from({length:3}).map((_,i)=><Skeleton key={i} className="h-32 rounded-2xl border border-border" />)}</div> : null}
        {!loading && items.length === 0 ? <Card><CardContent className="py-14 text-center"><p className="font-semibold text-navy">No payments yet</p><p className="mt-2 text-sm text-muted-foreground">Payments you make will appear here.</p></CardContent></Card> : null}
        {items.map((p) => {
          const refunded = p.refunds.filter(r => ["SUCCEEDED","REQUESTED","PROCESSING"].includes(r.status)).reduce((s,r)=>s+r.amountCents,0);
          const remaining = p.amountCents - refunded;
          return (
          <Card key={p.id}>
            <CardContent className="p-5 space-y-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2"><p className="font-semibold text-navy">{title(p)}</p><StatusBadge status={p.status} />{p.isTestMode ? <span className="inline-flex rounded-full border border-accent/60 bg-accent-soft px-2.5 py-1 text-xs font-bold text-foreground">TEST MODE</span> : null}</div>
                  <p className="mt-1 text-xs text-muted-foreground">Ref {ref(p)} · {p.provider}</p>
                  <p className="mt-1 text-xs text-muted-foreground">Created {new Date(p.createdAt).toLocaleString()}{p.paidAt ? ` · Paid ${new Date(p.paidAt).toLocaleString()}` : ""}</p>
                  {p.refunds.length > 0 ? <p className="mt-2 text-xs text-warning">Refunds: {p.refunds.map((r) => `${money(r.amountCents, p.currency)} (${r.status})`).join(", ")}</p> : null}
                </div>
                <div className="sm:text-right"><p className="text-lg font-semibold text-navy">{money(p.amountCents, p.currency)}</p><p className="mt-1 text-xs text-muted-foreground">Remaining refundable: {money(Math.max(0,remaining), p.currency)}</p></div>
              </div>
              {p.status === "SUCCEEDED" && remaining > 0 ? (
                <div className="grid gap-3 border-t border-border pt-4 sm:grid-cols-[180px_minmax(0,1fr)_auto] sm:items-end">
                  <div className="space-y-1"><label htmlFor={`refund-amount-${p.id}`} className="text-xs font-medium text-muted-foreground">Refund amount (minor units)</label><Input id={`refund-amount-${p.id}`} value={amount[p.id] ?? ""} onChange={(e)=>setAmount(s=>({...s,[p.id]:e.target.value}))} placeholder={String(remaining)} className="h-10" /></div>
                  <div className="space-y-1"><label className="text-xs font-medium text-muted-foreground">Reason (optional)</label><Input value={reason[p.id] ?? ""} onChange={(e)=>setReason(s=>({...s,[p.id]:e.target.value}))} placeholder="Reason" className="h-10" /></div>
                  <Button variant="outline" disabled={busy===p.id} onClick={()=>void requestRefund(p)}>{busy===p.id?"Submitting...":"Request refund"}</Button>
                </div>
              ) : null}
            </CardContent>
          </Card>
        );})}
      </div>

      <Card>
        <CardHeader><CardTitle as="h2" className="text-lg">My refund requests</CardTitle><CardDescription>Track refund request status.</CardDescription></CardHeader>
        <CardContent className="space-y-3">
          {!loading && refunds.length === 0 ? <div className="rounded-xl border border-dashed border-border bg-muted/60 p-8 text-center text-sm text-muted-foreground">No refund requests.</div> : null}
          {refunds.map((r) => (
            <div key={r.id} className="flex flex-col gap-2 rounded-xl border border-border p-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="flex flex-wrap items-center gap-2"><p className="text-sm font-medium text-navy">{money(r.amountCents, r.currency)}</p><StatusBadge status={r.status} /></div>
                <p className="mt-1 text-xs text-muted-foreground">{r.reason ?? "No reason"} · {new Date(r.createdAt).toLocaleString()}</p>
              </div>
              <span className="text-xs text-muted-foreground font-mono">Payment {r.payment.id.slice(0,8)}</span>
            </div>
          ))}
        </CardContent>
      </Card>
      <Dialog open={pendingRefund !== null} onClose={() => setPendingRefund(null)} title="Request this refund?" description={pendingRefund ? `Request refund of ${pendingRefund.cents} minor units for this payment? Refund requests are subject to backend eligibility and admin review.` : undefined} confirmLabel="Request refund" confirmVariant="danger" onConfirm={() => { const p = pendingRefund; setPendingRefund(null); if (p) void doRequestRefund(p.payment, p.cents); }} />
    </div>
  );
}
