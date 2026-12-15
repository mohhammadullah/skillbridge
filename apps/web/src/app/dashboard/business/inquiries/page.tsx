"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

type B = { id: string; name: string; slug: string; status: string };

export default function BusinessInquiriesPage() {
  const [items, setItems] = useState<B[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void (async () => {
      try {
        const r = await fetch("/api/local-businesses/me", { cache: "no-store" });
        const d = await r.json().catch(() => null);
        if (!r.ok) throw new Error((d as { message?: string } | null)?.message ?? "Failed to load businesses");
        setItems(Array.isArray(d) ? (d as B[]) : []);
      } catch (e) {
        setErr(e instanceof Error ? e.message : "Failed to load businesses");
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Business</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy sm:text-4xl">Inquiries</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">Pick a business to view its opening hours and work customer inquiries. Team members with inquiry permission open the same page.</p>
      </div>
      {err ? <Alert variant="destructive">{err}</Alert> : null}
      {loading ? <Skeleton className="h-24 rounded-2xl border border-border" /> : null}
      {!loading && items.length === 0 ? (
        <Card><CardContent className="py-10 text-center"><p className="font-semibold text-navy">No businesses yet</p><p className="mt-2 text-sm text-muted-foreground">Create a business profile first — inquiries arrive once it is approved and listed.</p></CardContent></Card>
      ) : null}
      <div className="space-y-3">
        {items.map((b) => (
          <Card key={b.id}>
            <CardContent className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="font-semibold text-navy">{b.name}</p>
                <p className="text-sm text-muted-foreground">{b.status} · /local/{b.slug}</p>
              </div>
              <Button size="sm" asChild><Link href={`/dashboard/business/${b.id}`}>Open hours & inquiries</Link></Button>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
