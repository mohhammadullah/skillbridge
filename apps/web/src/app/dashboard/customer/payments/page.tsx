"use client";

import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Card, CardContent } from "@/components/ui/card";

type Payment = {
  id: string;
  status: string;
  amountCents: number;
  currency: string;
  provider: string;
  createdAt: string;
  paidAt: string | null;
  order: { id: string; orderNumber: string; status: string; contract: { title: string } };
  refunds: Array<{ id: string; amountCents: number; status: string }>;
};

function money(cents: number, currency: string) {
  return `${currency} ${(cents / 100).toFixed(2)}`;
}

export default function CustomerPaymentsPage() {
  const [items, setItems] = useState<Payment[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/payments/me", { cache: "no-store" });
        const data = await res.json();
        if (!res.ok) throw new Error((data as { message?: string })?.message ?? "Failed to load payments");
        setItems(Array.isArray(data) ? (data as Payment[]) : []);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Failed to load payments");
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <p className="text-electric-blue text-sm font-semibold uppercase tracking-[0.18em]">Finance</p>
        <h1 className="text-navy mt-2 text-3xl font-bold tracking-tight">Payments</h1>
        <p className="text-muted-foreground mt-2 text-sm">Your order payment history. Amounts are shown only from backend records.</p>
      </div>
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      {loading ? <p className="text-muted-foreground text-sm">Loading...</p> : null}
      {!loading && items.length === 0 ? <Card><CardContent className="py-10 text-center text-sm text-muted-foreground">No payments yet.</CardContent></Card> : null}
      <div className="space-y-3">
        {items.map((p) => (
          <Card key={p.id}>
            <CardContent className="p-5">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-navy font-semibold">{p.order.contract.title}</p>
                  <p className="text-muted-foreground mt-1 text-xs">Order {p.order.orderNumber} · Provider: {p.provider}</p>
                  <p className="text-muted-foreground mt-1 text-xs">Created {new Date(p.createdAt).toLocaleString()}{p.paidAt ? ` · Paid ${new Date(p.paidAt).toLocaleString()}` : ""}</p>
                  {p.refunds.length > 0 ? <p className="mt-2 text-xs text-amber-700">Refunds: {p.refunds.map((r) => `${money(r.amountCents, p.currency)} (${r.status})`).join(", ")}</p> : null}
                </div>
                <div className="text-right">
                  <p className="text-navy font-semibold">{money(p.amountCents, p.currency)}</p>
                  <span className="mt-2 inline-flex rounded-full border px-2 py-0.5 text-xs font-semibold">{p.status}</span>
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
