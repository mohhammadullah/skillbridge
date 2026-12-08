"use client";

import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

type Payment = {
  id: string; status: string; amountCents: number; currency: string; provider: string; createdAt: string; paidAt: string | null;
  order?: { id: string; orderNumber: string; status: string; contract: { title: string } } | null;
  productOrder?: { id: string; orderNumber: string; status: string } | null;
  appointmentBooking?: { id: string; bookingNumber: string; status: string; service: { title: string } } | null;
  refunds: Array<{ id: string; amountCents: number; status: string }>;
};
type Refund = { id: string; amountCents: number; currency: string; status: string; reason: string | null; createdAt: string; payment: { id: string; status: string; orderId: string | null; productOrderId: string | null; appointmentBookingId: string | null } };

function money(cents: number, currency: string) { return `${currency} ${(cents / 100).toFixed(2)}`; }
function title(p: Payment) { return p.order?.contract.title ?? p.productOrder?.orderNumber ?? p.appointmentBooking?.service.title ?? "Payment"; }
function ref(p: Payment) { return p.order?.orderNumber ?? p.productOrder?.orderNumber ?? p.appointmentBooking?.bookingNumber ?? p.id; }

export default function CustomerPaymentsPage() {
  const [items, setItems] = useState<Payment[]>([]);
  const [refunds, setRefunds] = useState<Refund[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [amount, setAmount] = useState<Record<string, string>>({});
  const [reason, setReason] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);

  async function load() {
    setLoading(true); setError(null);
    try {
      const [pRes, rRes] = await Promise.all([fetch("/api/payments/me", { cache: "no-store" }), fetch("/api/payments/refunds/me", { cache: "no-store" })]);
      const pData = await pRes.json(); const rData = await rRes.json();
      if (!pRes.ok) throw new Error((pData as { message?: string })?.message ?? "Failed to load payments");
      if (!rRes.ok) throw new Error((rData as { message?: string })?.message ?? "Failed to load refunds");
      setItems(Array.isArray(pData) ? (pData as Payment[]) : []);
      setRefunds(Array.isArray(rData) ? (rData as Refund[]) : []);
    } catch (e) { setError(e instanceof Error ? e.message : "Failed to load"); } finally { setLoading(false); }
  }
  useEffect(() => { void load(); }, []);

  async function requestRefund(payment: Payment) {
    const cents = Number(amount[payment.id] ?? "");
    if (!Number.isInteger(cents) || cents <= 0) { setError("Enter a valid refund amount in minor units (e.g. 1000 = 10.00)."); return; }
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
        <p className="text-sm font-semibold uppercase tracking-[0.18em] text-electric-blue">Customer finance</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy">Payments</h1>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">Payment history across orders, product orders, and appointments. Backend records only.</p>
      </div>
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      {loading ? <p className="text-sm text-muted-foreground">Loading payments...</p> : null}
      {!loading && items.length === 0 ? <Card><CardContent className="py-12 text-center text-sm text-muted-foreground">No payments yet.</CardContent></Card> : null}
      <div className="space-y-3">
        {items.map((p) => {
          const refunded = p.refunds.filter(r => ["SUCCEEDED","REQUESTED","PROCESSING"].includes(r.status)).reduce((s,r)=>s+r.amountCents,0);
          const remaining = p.amountCents - refunded;
          return (
          <Card key={p.id}>
            <CardContent className="p-5 space-y-3">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <p className="font-semibold text-navy">{title(p)}</p>
                  <p className="mt-1 text-xs text-muted-foreground">Ref {ref(p)} · {p.provider}</p>
                  <p className="mt-1 text-xs text-muted-foreground">Created {new Date(p.createdAt).toLocaleString()}{p.paidAt ? ` · Paid ${new Date(p.paidAt).toLocaleString()}` : ""}</p>
                  {p.refunds.length > 0 ? <p className="mt-2 text-xs text-amber-700">Refunds: {p.refunds.map((r) => `${money(r.amountCents, p.currency)} (${r.status})`).join(", ")}</p> : null}
                </div>
                <div className="sm:text-right">
                  <p className="font-semibold text-navy">{money(p.amountCents, p.currency)}</p>
                  <span className="mt-2 inline-flex rounded-full border border-border bg-muted px-2.5 py-1 text-xs font-semibold text-muted-foreground">{p.status}</span>
                </div>
              </div>
              {p.status === "SUCCEEDED" && remaining > 0 ? (
                <div className="flex flex-col gap-3 border-t border-border pt-4 sm:flex-row sm:flex-wrap sm:items-end">
                  <div className="space-y-1"><label className="text-xs text-muted-foreground">Refund amount (minor units, remaining {remaining})</label><Input value={amount[p.id] ?? ""} onChange={(e)=>setAmount(s=>({...s,[p.id]:e.target.value}))} placeholder={String(remaining)} className="h-9 sm:w-40" /></div>
                  <div className="space-y-1"><label className="text-xs text-muted-foreground">Reason (optional)</label><Input value={reason[p.id] ?? ""} onChange={(e)=>setReason(s=>({...s,[p.id]:e.target.value}))} placeholder="Reason" className="h-9 sm:w-56" /></div>
                  <Button size="sm" variant="outline" disabled={busy===p.id} onClick={()=>void requestRefund(p)}>{busy===p.id?"Submitting...":"Request refund"}</Button>
                </div>
              ) : null}
            </CardContent>
          </Card>
        );})}
      </div>

      <div className="space-y-3">
        <h2 className="text-xl font-semibold text-navy">My refund requests</h2>
        {!loading && refunds.length === 0 ? <Card><CardContent className="py-8 text-sm text-muted-foreground">No refund requests.</CardContent></Card> : null}
        {refunds.map((r) => (
          <Card key={r.id}><CardContent className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between"><div><p className="text-sm font-medium text-navy">{money(r.amountCents, r.currency)} · {r.status}</p><p className="mt-1 text-xs text-muted-foreground">{r.reason ?? "No reason"} · {new Date(r.createdAt).toLocaleString()}</p></div><span className="text-xs text-muted-foreground">Payment {r.payment.id.slice(0,8)}</span></CardContent></Card>
        ))}
      </div>
    </div>
  );
}
