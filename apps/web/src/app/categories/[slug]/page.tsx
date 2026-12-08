"use client";

import Link from "next/link";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { listCategories, listServices } from "@/lib/marketplace/client";
import type { PaginatedServices, ServiceCategory } from "@/lib/marketplace/types";
import { ServiceCard } from "@/components/marketplace/service-card";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export default function CategoryPage(): React.JSX.Element {
  const params = useParams<{ slug: string }>();
  const slug = params.slug;
  const [category, setCategory] = useState<ServiceCategory | null>(null);
  const [data, setData] = useState<PaginatedServices | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    void (async () => {
      try {
        const cats = await listCategories();
        const found = cats.find((c) => c.slug === slug) ?? null;
        if (cancelled) return;
        setCategory(found);
        if (!found) {
          setData(null);
          setError("Category not found.");
          return;
        }
        const services = await listServices({ category: slug, page: "1", limit: "24", sort: "newest" });
        if (cancelled) return;
        setData(services);
      } catch (e: unknown) {
        if (!cancelled) setError(e instanceof Error ? e.message : "Failed to load category");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [slug]);

  return (
    <main className="min-h-screen bg-background">
      <SiteHeader />
      <div className="container-page py-8">
        <div className="mb-8 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="text-electric-blue text-sm font-semibold uppercase tracking-[0.18em]">Category</p>
            <h1 className="text-navy mt-2 text-4xl font-bold tracking-tight">{category?.name ?? "Services"}</h1>
            <p className="text-muted-foreground mt-2 max-w-2xl text-sm leading-6">{category?.description ?? "Browse approved services in this category."}</p>
          </div>
          <Button variant="outline" asChild><Link href="/services">All services</Link></Button>
        </div>

        {error && !loading && !category ? (
          <Card><CardContent className="space-y-4 py-10 text-center"><p className="text-lg font-semibold text-navy">Category unavailable</p><p className="text-sm text-muted-foreground">{error}</p><div><Button variant="outline" asChild><Link href="/services">Browse services</Link></Button></div></CardContent></Card>
        ) : null}
        {error && !loading && category ? <Alert variant="destructive">{error}</Alert> : null}

        {loading ? (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="bg-card animate-pulse rounded-xl border"><div className="bg-muted aspect-[16/9]" /><div className="space-y-3 p-5"><div className="bg-muted h-4 w-2/3 rounded" /><div className="bg-muted h-4 w-full rounded" /></div></div>
            ))}
          </div>
        ) : null}

        {!loading && data && data.items.length === 0 ? (
          <Card><CardContent className="py-14 text-center"><p className="text-navy text-lg font-semibold">No services in this category yet</p><p className="text-muted-foreground mt-2 text-sm">Approved services will appear here as freelancers publish them.</p></CardContent></Card>
        ) : null}

        {!loading && data && data.items.length > 0 ? (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {data.items.map((service) => <ServiceCard key={service.id} service={service} />)}
          </div>
        ) : null}
      </div>
      <SiteFooter />
    </main>
  );
}
