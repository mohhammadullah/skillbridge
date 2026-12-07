"use client";

import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Card, CardContent } from "@/components/ui/card";

type Earning = {
  id: string;
  grossAmountCents: number;
  platformFeeCents: number;
  netAmountCents: number;
  currency: string;
  platformFeeBps: number;
  createdAt: string;
  order: { id: string; orderNumber: string };
};

type Summary = {
  items: Earning[];
  totals: { count: number; grossAmountCents: number; platformFeeCents: number; netAmountCents: number };
  platformFeeBps: number;
};

function money(cents: number, currency: string) {
  return `${currency} ${(cents / 100).toFixed(2)}`;
}

export default function FreelancerEarningsPage() {
  const [data, setData] = useState<Summary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/payments/earnings/me", { cache: "no-store" });
        const payload = await res.json();
        if (!res.ok) throw new Error((payload as { message?: string })?.message ?? "Failed to load earnings");
        setData(payload as Summary);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Failed to load earnings");
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <p className="text-electric-blue text-sm font-semibold uppercase tracking-[0.18em]">Finance</p>
        <h1 className="text-navy mt-2 text-3xl font-bold tracking-tight">Earnings</h1>
        <p className="text-muted-foreground mt-2 text-sm">Earnings are calculated on the backend from confirmed payment records.</p>
      </div>
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      {loading ? <p className="text-muted-foreground text-sm">Loading...</p> : null}
      {data ? (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <Card><CardContent className="p-5"><p className="text-muted-foreground text-xs uppercase">Gross</p><p className="text-navy mt-2 text-2xl font-bold">{money(data.totals.grossAmountCents, data.items[0]?.currency ?? "BDT")}</p></CardContent></Card>
            <Card><CardContent className="p-5"><p className="text-muted-foreground text-xs uppercase">Platform fee</p><p className="text-navy mt-2 text-2xl font-bold">{money(data.totals.platformFeeCents, data.items[0]?.currency ?? "BDT")}</p><p className="text-muted-foreground mt-1 text-xs">Fee: {data.platformFeeBps} bps</p></CardContent></Card>
            <Card><CardContent className="p-5"><p className="text-muted-foreground text-xs uppercase">Net</p><p className="text-navy mt-2 text-2xl font-bold">{money(data.totals.netAmountCents, data.items[0]?.currency ?? "BDT")}</p></CardContent></Card>
          </div>
          <div className="space-y-3">
            {data.items.map((e) => (
              <Card key={e.id}>
                <CardContent className="p-5 flex items-start justify-between gap-4">
                  <div>
                    <p className="text-navy font-semibold">Order {e.order.orderNumber}</p>
                    <p className="text-muted-foreground mt-1 text-xs">{new Date(e.createdAt).toLocaleString()} · Fee {e.platformFeeBps} bps</p>
                  </div>
                  <div className="text-right text-sm">
                    <p>Gross: {money(e.grossAmountCents, e.currency)}</p>
                    <p className="text-muted-foreground">Fee: -{money(e.platformFeeCents, e.currency)}</p>
                    <p className="text-navy font-semibold">Net: {money(e.netAmountCents, e.currency)}</p>
                  </div>
                </CardContent>
              </Card>
            ))}
            {data.items.length === 0 ? <Card><CardContent className="py-10 text-center text-sm text-muted-foreground">No earnings yet.</CardContent></Card> : null}
          </div>
        </>
      ) : null}
    </div>
  );
}
