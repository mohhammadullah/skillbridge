"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { Card, CardContent } from "@/components/ui/card";
import type { AuthUser } from "@/lib/auth/types";

type Earning = { id: string; grossAmountCents: number; platformFeeCents: number; netAmountCents: number; currency: string; createdAt: string; order: { id: string; orderNumber: string } | null; bookingId?: string | null };
type Summary = { items: Earning[]; totals: { count: number; grossAmountCents: number; platformFeeCents: number; netAmountCents: number }; platformFeeBps: number };
type Balance = { availableCents: number; reservedCents: number; currency: string };

const money = (c: number, cur: string) => `${cur} ${(c / 100).toFixed(2)}`;

export default function DemoEarningsPage() {
  const router = useRouter();
  const [data, setData] = useState<Summary | null>(null);
  const [bal, setBal] = useState<Balance | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const meRes = await fetch("/api/demo/auth/me", { cache: "no-store" });
        if (meRes.status === 401) { router.push("/demo/login?next=/demo/earnings"); return; }
        const me = await meRes.json().catch(() => null) as AuthUser | null;
        if (me?.role !== "FREELANCER") { setError("Demo earnings are for the demo freelancer account."); return; }
        const [eRes, bRes] = await Promise.all([
          fetch("/api/demo/payments/earnings/me", { cache: "no-store" }),
          fetch("/api/demo/payouts/balance?recipientType=FREELANCER&currency=BDT", { cache: "no-store" }),
        ]);
        const e = await eRes.json().catch(() => null);
        const b = await bRes.json().catch(() => null);
        if (!eRes.ok) throw new Error((e as { message?: string } | null)?.message ?? "Could not load demo earnings");
        setData(e as Summary);
        if (bRes.ok) setBal(b as Balance);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not load demo earnings");
      } finally { setLoading(false); }
    })();
  }, [router]);

  const cur = data?.items[0]?.currency ?? bal?.currency ?? "BDT";
  const feePct = data ? `${(data.platformFeeBps / 100).toFixed(2)}%` : "2%";

  return (
    <div className="container-page space-y-6 py-8">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-electric-blue">Stripe test mode demo</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy">Demo earnings</h1>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          STRIPE TEST MODE — NO REAL MONEY. Test earnings from settled demo payments, with the {feePct} platform fee and 7-day hold applied.
        </p>
      </div>
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      {loading ? <p className="text-sm text-muted-foreground">Loading demo earnings...</p> : null}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card><CardContent className="p-5"><p className="text-xs text-muted-foreground">Gross</p><p className="mt-1 text-2xl font-bold text-navy">{money(data?.totals.grossAmountCents ?? 0, cur)}</p></CardContent></Card>
        <Card><CardContent className="p-5"><p className="text-xs text-muted-foreground">Platform fee ({feePct})</p><p className="mt-1 text-2xl font-bold text-navy">{money(data?.totals.platformFeeCents ?? 0, cur)}</p></CardContent></Card>
        <Card><CardContent className="p-5"><p className="text-xs text-muted-foreground">Net earned</p><p className="mt-1 text-2xl font-bold text-navy">{money(data?.totals.netAmountCents ?? 0, cur)}</p></CardContent></Card>
        <Card><CardContent className="p-5"><p className="text-xs text-muted-foreground">Available (after 7-day hold)</p><p className="mt-1 text-2xl font-bold text-navy">{money(bal?.availableCents ?? 0, cur)}</p></CardContent></Card>
      </div>
      <Card><CardContent className="space-y-4 p-6">
        <h2 className="text-lg font-semibold text-navy">Test earnings history</h2>
        {!loading && (data?.items.length ?? 0) === 0 ? <p className="text-sm text-muted-foreground">No test earnings yet. Complete a demo booking payment as the customer first.</p> : null}
        {data?.items.map((it) => (
          <div key={it.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3 last:border-0 last:pb-0">
            <div>
              <p className="font-semibold text-navy">{it.order ? `Order ${it.order.orderNumber}` : "Service booking"}</p>
              <p className="text-xs text-muted-foreground">{new Date(it.createdAt).toLocaleString()}</p>
            </div>
            <p className="text-sm text-muted-foreground">
              Gross {money(it.grossAmountCents, it.currency)} · Fee {money(it.platformFeeCents, it.currency)} · Net {money(it.netAmountCents, it.currency)}
            </p>
          </div>
        ))}
      </CardContent></Card>
    </div>
  );
}
