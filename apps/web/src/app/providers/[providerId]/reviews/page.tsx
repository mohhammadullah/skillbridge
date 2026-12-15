"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";

import { VerifiedTransactionBadge, type ReviewSourceKind } from "@/components/reviews/verified-transaction-badge";
import { StatusBadge } from "@/components/ui/status-badge";

type Review = { id: string; rating: number; comment: string | null; createdAt: string; sourceKind?: ReviewSourceKind | null; verifiedTransaction?: boolean | null; reviewer: { name: string | null } };
type Response = { items: Review[]; summary: { averageRating: number | null; totalReviews: number } };
type VerificationStatus = { verified: boolean };

export default function ProviderReviewsPage() {
  const params = useParams<{ providerId: string }>();
  const [data, setData] = useState<Response | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [verified, setVerified] = useState(false);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        const res = await fetch(`/api/reviews/provider/${params.providerId}`, { cache: "no-store" });
        const payload = await res.json().catch(() => null);
        if (!res.ok) throw new Error((payload as { message?: string } | null)?.message ?? "Failed to load reviews");
        setData(payload as Response);
        const vRes = await fetch(`/api/provider-verification/status/${params.providerId}`, { cache: "no-store" });
        if (vRes.ok) { const v = (await vRes.json().catch(() => null)) as VerificationStatus | null; setVerified(v?.verified === true); }
      } catch (e) { setError(e instanceof Error ? e.message : "Failed to load reviews"); }
      finally { setLoading(false); }
    })();
  }, [params.providerId]);

  return (
    <main className="min-h-screen bg-background"><SiteHeader />
      <div className="container-page py-8 sm:py-10 space-y-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="section-kicker">Provider reviews</p>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <h1 className="text-3xl font-bold tracking-tight text-navy sm:text-4xl">Ratings & reviews</h1>
              {verified ? <StatusBadge status="VERIFIED">Verified provider</StatusBadge> : null}
            </div>
            {data ? <p className="mt-2 text-sm text-muted-foreground">Average: {data.summary.averageRating ?? "—"} / 5 · {data.summary.totalReviews} review(s)</p> : null}
          </div>
          <Button size="sm" variant="outline" asChild><Link href={`/dashboard/customer/reports?targetType=USER&targetId=${params.providerId}`}>Report provider</Link></Button>
        </div>
        {error ? <Alert variant="destructive">{error}</Alert> : null}
        {loading ? <div className="space-y-3">{Array.from({length:3}).map((_,i)=><div key={i} className="animate-pulse motion-reduce:animate-none rounded-2xl border bg-card p-5"><div className="h-4 w-1/3 rounded bg-muted"/><div className="mt-3 h-4 w-full rounded bg-muted"/></div>)}</div> : null}
        {!loading && !error ? <div className="space-y-3">
          {data?.items.map((r) => (
            <Card key={r.id}><CardContent className="p-5"><div className="flex items-start justify-between gap-3"><div><p className="font-semibold text-navy">{r.reviewer.name ?? "Customer"} · {r.rating}/5 <VerifiedTransactionBadge sourceKind={r.sourceKind} verifiedTransaction={r.verifiedTransaction} /></p><p className="mt-1 text-xs text-muted-foreground">{new Date(r.createdAt).toLocaleString()}</p>{r.comment ? <p className="mt-3 text-sm leading-6 text-muted-foreground">{r.comment}</p> : null}</div><Button size="sm" variant="ghost" asChild><Link href={`/dashboard/customer/reports?targetType=REVIEW&targetId=${r.id}`}>Report</Link></Button></div></CardContent></Card>
          ))}
          {data && data.items.length === 0 ? <Card><CardContent className="py-14 text-center"><p className="text-lg font-semibold text-navy">No published reviews yet</p><p className="mt-2 text-sm text-muted-foreground">Reviews will appear here after completed work is reviewed.</p></CardContent></Card> : null}
        </div> : null}
      </div>
      <SiteFooter />
    </main>
  );
}
