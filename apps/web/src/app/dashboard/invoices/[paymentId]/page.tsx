"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

type Invoice = {
  invoiceNumber: string;
  issuedAt: string;
  isTestMode: boolean;
  watermark: string | null;
  paymentId: string;
  provider: string;
  status: string;
  currency: string;
  grossCents: number;
  platformFeeCents: number | null;
  platformFeeBps: number | null;
  netCents: number | null;
  buyer: { id: string; name: string | null; email: string } | null;
  payee: { id: string; name: string | null; email: string } | null;
  refunds: Array<{ id: string; amountCents: number; status: string; createdAt: string }>;
};

function money(cents: number | null | undefined, currency: string) {
  try {
    return new Intl.NumberFormat("en-BD", { style: "currency", currency, maximumFractionDigits: 2 }).format((cents ?? 0) / 100);
  } catch {
    return `${currency} ${((cents ?? 0) / 100).toFixed(2)}`;
  }
}

export default function InvoicePage() {
  const params = useParams<{ paymentId: string }>();
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/payments/${encodeURIComponent(params.paymentId)}/invoice`, { cache: "no-store" });
        const d = await res.json().catch(() => null);
        if (!res.ok) throw new Error((d as { message?: string } | null)?.message ?? "Failed to load invoice");
        if (!cancelled) setInvoice(d as Invoice);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "Failed to load invoice");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [params.paymentId]);

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Invoice</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy sm:text-4xl">{invoice ? invoice.invoiceNumber : "Invoice"}</h1>
      </div>

      {error ? <Alert variant="destructive">{error}</Alert> : null}
      {loading ? <div className="h-64 animate-pulse motion-reduce:animate-none rounded-2xl border bg-card motion-reduce:animate-none" /> : null}

      {!loading && invoice ? (
        <>
          {invoice.watermark ? (
            <Alert variant="destructive"><span className="font-bold">{invoice.watermark}</span> — this payment was made with a test card; no real money moved and this document has no financial validity.</Alert>
          ) : null}
          <Card className="print:shadow-none">
            <CardContent className="space-y-5 p-6 sm:p-8">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
                <div>
                  <p className="text-lg font-bold text-navy">SkillBridge</p>
                  <p className="text-sm text-muted-foreground">Issued {new Date(invoice.issuedAt).toLocaleString()}</p>
                </div>
                <div className="flex gap-2 print:hidden">
                  <Button type="button" variant="outline" size="sm" onClick={() => window.print()}>Print / save PDF</Button>
                  <Button type="button" variant="ghost" size="sm" asChild><Link href="/dashboard">Back to dashboard</Link></Button>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Billed to</p>
                  <p className="mt-1 font-medium text-navy">{invoice.buyer?.name ?? "Customer"}</p>
                  <p className="text-sm text-muted-foreground">{invoice.buyer?.email}</p>
                </div>
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Payee</p>
                  <p className="mt-1 font-medium text-navy">{invoice.payee?.name ?? "Freelancer"}</p>
                  <p className="text-sm text-muted-foreground">{invoice.payee?.email}</p>
                </div>
              </div>

              <dl className="space-y-2 text-sm">
                <div className="flex justify-between border-b border-border/70 py-2"><dt className="text-muted-foreground">Payment status</dt><dd className="font-medium text-navy">{invoice.status}</dd></div>
                <div className="flex justify-between border-b border-border/70 py-2"><dt className="text-muted-foreground">Gross amount</dt><dd className="font-medium text-navy">{money(invoice.grossCents, invoice.currency)}</dd></div>
                {invoice.platformFeeCents !== null ? (
                  <div className="flex justify-between border-b border-border/70 py-2"><dt className="text-muted-foreground">Platform fee (2%)</dt><dd className="font-medium text-navy">−{money(invoice.platformFeeCents, invoice.currency)}</dd></div>
                ) : null}
                {invoice.netCents !== null ? (
                  <div className="flex justify-between py-2"><dt className="font-semibold text-navy">Net to payee</dt><dd className="font-semibold text-navy">{money(invoice.netCents, invoice.currency)}</dd></div>
                ) : null}
              </dl>

              <p className="text-xs text-muted-foreground">
                Payment {invoice.paymentId.slice(0, 8)} · Provider {invoice.provider}
                {invoice.platformFeeBps !== null ? ` · Fee basis ${invoice.platformFeeBps} bps` : ""}
                {invoice.isTestMode ? " · Test-mode payment (Stripe test card)" : ""}
              </p>

              {invoice.refunds.length > 0 ? (
                <div>
                  <p className="text-sm font-semibold text-navy">Refunds</p>
                  <ul className="mt-2 space-y-1 text-sm text-muted-foreground">
                    {invoice.refunds.map((r) => (
                      <li key={r.id}>{money(r.amountCents, invoice.currency)} · {r.status} · {new Date(r.createdAt).toLocaleString()}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </CardContent>
          </Card>
        </>
      ) : null}
    </div>
  );
}
