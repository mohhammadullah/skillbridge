"use client";

import Link from "next/link";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { useEffect, useMemo, useState } from "react";
import { listCategories, listServices } from "@/lib/marketplace/client";
import type { PaginatedServices, ServiceCategory } from "@/lib/marketplace/types";
import { ServiceCard } from "@/components/marketplace/service-card";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(t);
  }, [value, delayMs]);
  return debounced;
}

export default function ServicesPage(): React.JSX.Element {
  const [categories, setCategories] = useState<ServiceCategory[]>([]);
  const [data, setData] = useState<PaginatedServices | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const [type, setType] = useState("");
  const [deliveryMode, setDeliveryMode] = useState("");
  const [city, setCity] = useState("");
  const [minPrice, setMinPrice] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [sort, setSort] = useState("newest");
  const [page, setPage] = useState(1);

  const dq = useDebouncedValue(q, 350);
  const dCity = useDebouncedValue(city, 350);
  const dMin = useDebouncedValue(minPrice, 350);
  const dMax = useDebouncedValue(maxPrice, 350);

  useEffect(() => {
    void listCategories().then(setCategories).catch(() => setCategories([]));
  }, []);

  useEffect(() => { setPage(1); }, [dq, category, type, deliveryMode, dCity, dMin, dMax, sort]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    void listServices({ q: dq, category, type, deliveryMode, city: dCity, minPrice: dMin, maxPrice: dMax, sort, page: String(page), limit: "12" })
      .then((res) => { if (!cancelled) setData(res); })
      .catch((e: unknown) => { if (!cancelled) setError(e instanceof Error ? e.message : "Failed to load services"); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [dq, category, type, deliveryMode, dCity, dMin, dMax, sort, page]);

  const totalPages = data?.meta.totalPages ?? 1;

  const activeFilters = useMemo(() => [dq, category, type, deliveryMode, dCity, dMin, dMax].filter(Boolean).length, [dq, category, type, deliveryMode, dCity, dMin, dMax]);

  return (
    <main className="min-h-screen bg-background">
      <SiteHeader />
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="text-electric-blue text-sm font-semibold uppercase tracking-[0.18em]">Marketplace</p>
            <h1 className="text-navy mt-2 text-4xl font-bold tracking-tight">Find the right service</h1>
            <p className="text-muted-foreground mt-2 max-w-2xl text-sm leading-6">Browse trusted digital and physical services from SkillBridge freelancers.</p>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" asChild><Link href="/">Home</Link></Button>
            <Button asChild><Link href="/register">Join SkillBridge</Link></Button>
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-[280px_1fr]">
          <aside className="space-y-4">
            <Card>
              <CardContent className="space-y-4 p-5">
                <div className="space-y-2">
                  <Label htmlFor="q">Search</Label>
                  <Input id="q" placeholder="Search services..." value={q} onChange={(e) => setQ(e.target.value)} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="category">Category</Label>
                  <select id="category" className="border-input bg-card flex h-10 w-full rounded-md border px-3 text-sm" value={category} onChange={(e) => setCategory(e.target.value)}>
                    <option value="">All categories</option>
                    {categories.map((c) => <option key={c.id} value={c.slug}>{c.name}</option>)}
                  </select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="type">Service type</Label>
                  <select id="type" className="border-input bg-card flex h-10 w-full rounded-md border px-3 text-sm" value={type} onChange={(e) => setType(e.target.value)}>
                    <option value="">All types</option>
                    <option value="DIGITAL">Digital</option>
                    <option value="PHYSICAL">Physical</option>
                  </select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="deliveryMode">Delivery mode</Label>
                  <select id="deliveryMode" className="border-input bg-card flex h-10 w-full rounded-md border px-3 text-sm" value={deliveryMode} onChange={(e) => setDeliveryMode(e.target.value)}>
                    <option value="">Any mode</option>
                    <option value="REMOTE">Remote</option>
                    <option value="ONSITE">On-site</option>
                    <option value="HYBRID">Hybrid</option>
                  </select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="city">Location (city)</Label>
                  <Input id="city" placeholder="e.g. Dhaka" value={city} onChange={(e) => setCity(e.target.value)} />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-2">
                    <Label htmlFor="minPrice">Min price</Label>
                    <Input id="minPrice" type="number" min="0" placeholder="0" value={minPrice} onChange={(e) => setMinPrice(e.target.value)} />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="maxPrice">Max price</Label>
                    <Input id="maxPrice" type="number" min="0" placeholder="Any" value={maxPrice} onChange={(e) => setMaxPrice(e.target.value)} />
                  </div>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="sort">Sort by</Label>
                  <select id="sort" className="border-input bg-card flex h-10 w-full rounded-md border px-3 text-sm" value={sort} onChange={(e) => setSort(e.target.value)}>
                    <option value="newest">Newest</option>
                    <option value="price_asc">Price: low to high</option>
                    <option value="price_desc">Price: high to low</option>
                  </select>
                </div>
                <Button variant="outline" className="w-full" onClick={() => { setQ(""); setCategory(""); setType(""); setDeliveryMode(""); setCity(""); setMinPrice(""); setMaxPrice(""); setSort("newest"); setPage(1); }}>
                  Clear filters{activeFilters > 0 ? ` (${activeFilters})` : ""}
                </Button>
              </CardContent>
            </Card>

            {categories.length > 0 ? (
              <Card>
                <CardContent className="p-5">
                  <p className="text-navy mb-3 text-sm font-semibold">Browse categories</p>
                  <div className="flex flex-wrap gap-2">
                    {categories.map((c) => (
                      <Link key={c.id} href={`/categories/${c.slug}`} className="bg-muted text-muted-foreground hover:text-navy rounded-full px-3 py-1.5 text-xs font-medium transition-colors">
                        {c.name}
                      </Link>
                    ))}
                  </div>
                </CardContent>
              </Card>
            ) : null}
          </aside>

          <section className="space-y-4">
            {error ? <Alert variant="destructive">{error}</Alert> : null}

            {loading ? (
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div key={i} className="bg-card animate-pulse rounded-xl border">
                    <div className="bg-muted aspect-[16/9]" />
                    <div className="space-y-3 p-5">
                      <div className="bg-muted h-3 w-24 rounded" />
                      <div className="bg-muted h-5 w-3/4 rounded" />
                      <div className="bg-muted h-4 w-full rounded" />
                      <div className="bg-muted h-4 w-2/3 rounded" />
                    </div>
                  </div>
                ))}
              </div>
            ) : null}

            {!loading && data && data.items.length === 0 ? (
              <Card>
                <CardContent className="py-14 text-center">
                  <p className="text-navy text-lg font-semibold">No services found</p>
                  <p className="text-muted-foreground mt-2 text-sm">Try adjusting your search or filters. New services appear after admin approval.</p>
                </CardContent>
              </Card>
            ) : null}

            {!loading && data && data.items.length > 0 ? (
              <>
                <div className="flex items-center justify-between text-sm">
                  <p className="text-muted-foreground">{data.meta.total} service{data.meta.total === 1 ? "" : "s"} found</p>
                  <p className="text-muted-foreground">Page {data.meta.page} of {data.meta.totalPages}</p>
                </div>
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                  {data.items.map((service) => <ServiceCard key={service.id} service={service} />)}
                </div>
                <div className="flex items-center justify-center gap-3 pt-2">
                  <Button variant="outline" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>Previous</Button>
                  <span className="text-muted-foreground text-sm">Page {page} of {totalPages}</span>
                  <Button variant="outline" disabled={page >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))}>Next</Button>
                </div>
              </>
            ) : null}
          </section>
        </div>
      </div>
          <SiteFooter />
    </main>
  );
}
