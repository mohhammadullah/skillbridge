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
      <div className="container-page py-8 sm:py-10 space-y-6">
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <Link href="/services" className="hover:text-navy">Services</Link><span>/</span><span className="text-foreground">{category?.name ?? "Category"}</span>
        </div>

        <div className="rounded-2xl border border-border bg-card p-6 sm:p-8">
          <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div>
              <p className="section-kicker">Category</p>
              <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy sm:text-4xl">{category?.name ?? "Services"}</h1>
              <p className="section-desc">{category?.description ?? "Browse approved services in this category."}</p>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" asChild><Link href="/services">All services</Link></Button>
            </div>
          </div>
        </div>

        {error && !loading && !category ? (
          <Card><CardContent className="space-y-4 py-12 text-center"><p className="text-lg font-semibold text-navy">Category unavailable</p><p className="text-sm text-muted-foreground">{error}</p><div><Button variant="outline" asChild><Link href="/services">Browse services</Link></Button></div></CardContent></Card>
        ) : null}
        {error && !loading && category ? <Alert variant="destructive">{error}</Alert> : null}

        {loading ? (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="animate-pulse motion-reduce:animate-none rounded-2xl border bg-card overflow-hidden"><div className="aspect-[16/10] bg-muted" /><div className="space-y-3 p-5"><div className="h-3 w-24 rounded bg-muted" /><div className="h-5 w-2/3 rounded bg-muted" /><div className="h-4 w-full rounded bg-muted" /></div></div>
            ))}
          </div>
        ) : null}

        {!loading && data && data.items.length === 0 ? (
          <Card><CardContent className="py-14 text-center"><p className="text-lg font-semibold text-navy">No services in this category yet</p><p className="mt-2 text-sm text-muted-foreground">Approved services will appear here as freelancers publish them.</p><div className="mt-5"><Button variant="outline" asChild><Link href="/services">Browse all services</Link></Button></div></CardContent></Card>
        ) : null}

        {!loading && data && data.items.length > 0 ? (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">{data.meta.total} service{data.meta.total === 1 ? "" : "s"} in this category</p>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {data.items.map((service) => <ServiceCard key={service.id} service={service} />)}
            </div>
          </div>
        ) : null}
      </div>
      <SiteFooter />
    </main>
  );
}
