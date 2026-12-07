"use client";

import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Card, CardContent } from "@/components/ui/card";

type Summary = {
  provider: { provider: string; configured: boolean; platformFeeBps: number };
  payments: Array<{ status: string; _count: { _all: number }; _sum: { amountCents: number | null } }>;
  refunds: Array<{ status: string; _count: { _all: number }; _sum: { amountCents: number | null } }>;
  earnings: { _count: number; _sum: { grossAmountCents: number | null; platformFeeCents: number | null; netAmountCents: number | null } };
};

function money(cents: number | null | undefined) {
  return `BDT ${((cents ?? 0) / 100).toFixed(2)}`;
}

export default function AdminPaymentsPage() {
  const [data, setData] = useState<Summary | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/payments/admin/summary", { cache: "no-store" });
        const payload = await res.json();
        if (!res.ok) throw new Error((payload as { message?: string })?.message ?? "Failed to load finance summary");
        setData(payload as Summary);
      } catch (e) { setError(e instanceof Error ? e.message : "Failed to load finance summary"); }
    })();
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <p className="text-electric-blue text-sm font-semibold uppercase tracking-[0.18em]">Admin finance</p>
        <h1 className="text-navy mt-2 text-3xl font-bold tracking-tight">Payments Overview</h1>
        <p className="text-muted-foreground mt-2 text-sm">Minimal finance overview from backend records. No real provider verification is claimed.</p>
      </div>
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      {data ? (
        <>
          <Card><CardContent className="p-5 text-sm"><p><span className="font-semibold">Provider:</span> {data.provider.provider} ({data.provider.configured ? "configured" : "not configured"})</p><p className="mt-1"><span className="font-semibold">Platform fee:</span> {data.provider.platformFeeBps} bps</p></CardContent></Card>
          <div className="grid gap-4 sm:grid-cols-3">
            <Card><CardContent className="p-5"><p className="text-xs uppercase text-muted-foreground">Gross captured (earnings records)</p><p className="text-navy mt-2 text-2xl font-bold">{money(data.earnings._sum.grossAmountCents)}</p></CardContent></Card>
            <Card><CardContent className="p-5"><p className="text-xs uppercase text-muted-foreground">Platform revenue</p><p className="text-navy mt-2 text-2xl font-bold">{money(data.earnings._sum.platformFeeCents)}</p></CardContent></Card>
            <Card><CardContent className="p-5"><p className="text-xs uppercase text-muted-foreground">Freelancer net</p><p className="text-navy mt-2 text-2xl font-bold">{money(data.earnings._sum.netAmountCents)}</p></CardContent></Card>
          </div>
          <Card><CardContent className="p-5"><p className="font-semibold mb-3">Payments by status</p><div className="space-y-2 text-sm">{data.payments.map((p) => <div key={p.status} className="flex justify-between"><span>{p.status}</span><span>{p._count._all} · {money(p._sum.amountCents)}</span></div>)}{data.payments.length===0?<p className="text-muted-foreground">No payments.</p>:null}</div></CardContent></Card>
          <Card><CardContent className="p-5"><p className="font-semibold mb-3">Refunds by status</p><div className="space-y-2 text-sm">{data.refunds.map((r) => <div key={r.status} className="flex justify-between"><span>{r.status}</span><span>{r._count._all} · {money(r._sum.amountCents)}</span></div>)}{data.refunds.length===0?<p className="text-muted-foreground">No refunds.</p>:null}</div></CardContent></Card>
        </>
      ) : null}
    </div>
  );
}
