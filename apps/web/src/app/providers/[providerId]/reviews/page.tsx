"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

type Review = { id: string; rating: number; comment: string | null; createdAt: string; reviewer: { name: string | null } };
type Response = { items: Review[]; summary: { averageRating: number | null; totalReviews: number } };
type VerificationStatus = { verified: boolean };

export default function ProviderReviewsPage() {
  const params = useParams<{ providerId: string }>();
  const [data, setData] = useState<Response | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [verified, setVerified] = useState(false);
  useEffect(() => {
    (async () => {
      try {
        const res = await fetch(`/api/reviews/provider/${params.providerId}`, { cache: "no-store" });
        const payload = await res.json();
        if (!res.ok) throw new Error((payload as { message?: string })?.message ?? "Failed to load reviews");
        setData(payload as Response);
        const vRes = await fetch(`/api/provider-verification/status/${params.providerId}`, { cache: "no-store" });
        if (vRes.ok) { const v = (await vRes.json()) as VerificationStatus; setVerified(v.verified === true); }
      } catch (e) { setError(e instanceof Error ? e.message : "Failed to load reviews"); }
    })();
  }, [params.providerId]);

  return (
    <main className="mx-auto max-w-4xl px-4 py-10 space-y-6">
      <div>
        <p className="text-electric-blue text-sm font-semibold uppercase tracking-[0.18em]">Provider reviews</p>
        <div className="mt-2 flex items-center gap-3"><h1 className="text-navy text-3xl font-bold tracking-tight">Ratings & Reviews</h1>{verified ? <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-800">Verified Provider</span> : null}</div>
        {data ? <div className="mt-2 flex items-center gap-3"><p className="text-muted-foreground text-sm">Average: {data.summary.averageRating ?? "—"} / 5 · {data.summary.totalReviews} review(s)</p><Button size="sm" variant="outline" asChild><Link href={`/dashboard/customer/reports?targetType=USER&targetId=${params.providerId}`}>Report provider</Link></Button></div> : null}
      </div>
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      <div className="space-y-3">
        {data?.items.map((r) => (
          <Card key={r.id}><CardContent className="p-5"><div className="flex items-start justify-between gap-3"><div><p className="text-navy font-semibold">{r.reviewer.name ?? "Customer"} · {r.rating}/5</p><p className="text-muted-foreground text-xs mt-1">{new Date(r.createdAt).toLocaleString()}</p>{r.comment ? <p className="mt-2 text-sm">{r.comment}</p> : null}</div><Button size="sm" variant="ghost" asChild><Link href={`/dashboard/customer/reports?targetType=REVIEW&targetId=${r.id}`}>Report</Link></Button></div></CardContent></Card>
        ))}
        {data && data.items.length === 0 ? <Card><CardContent className="py-10 text-center text-sm text-muted-foreground">No published reviews yet.</CardContent></Card> : null}
      </div>
    </main>
  );
}
