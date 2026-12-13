"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { listCategories, listServices } from "@/lib/marketplace/client";
import type { PaginatedServices, ServiceCategory } from "@/lib/marketplace/types";
import { ServiceCard } from "@/components/marketplace/service-card";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/components/auth/auth-provider";
import { AiSearchBox } from "@/components/ai/ai-search-box";

type SavedSearch = {
  id: string;
  name: string | null;
  alertEnabled: boolean;
  filters: {
    q?: string; category?: string; type?: string; deliveryMode?: string;
    city?: string; district?: string; minPrice?: number; maxPrice?: number;
    lat?: number; lng?: number; radiusKm?: number;
  };
};

function summarizeSavedSearch(s: SavedSearch): string {
  const f = s.filters || {};
  const parts: string[] = [];
  if (f.q) parts.push(`"${f.q}"`);
  if (f.category) parts.push(f.category);
  if (f.type) parts.push(f.type === "DIGITAL" ? "Digital" : "Physical");
  if (f.deliveryMode) parts.push(f.deliveryMode === "REMOTE" ? "Remote" : f.deliveryMode === "ONSITE" ? "On-site" : "Hybrid");
  if (f.city) parts.push(f.city);
  if (f.district) parts.push(f.district);
  if (f.lat !== undefined && f.lng !== undefined) parts.push(`within ${f.radiusKm ?? 25} km`);
  if (f.minPrice !== undefined || f.maxPrice !== undefined) parts.push(`${f.minPrice ?? 0}–${f.maxPrice ?? "any"}`);
  return parts.length ? parts.join(" · ") : "All services";
}

function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(t);
  }, [value, delayMs]);
  return debounced;
}

function readParam(sp: URLSearchParams, key: string): string {
  return sp.get(key) ?? "";
}

function ServicesPageContent(): React.JSX.Element {
  const { user } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const searchParamsString = searchParams.toString();

  const [categories, setCategories] = useState<ServiceCategory[]>([]);
  const [savedSearches, setSavedSearches] = useState<SavedSearch[]>([]);
  const [saveName, setSaveName] = useState("");
  const [saveBusy, setSaveBusy] = useState(false);
  const [savedError, setSavedError] = useState<string | null>(null);
  const [data, setData] = useState<PaginatedServices | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [q, setQ] = useState(() => readParam(searchParams, "q"));
  const [category, setCategory] = useState(() => readParam(searchParams, "category"));
  const [type, setType] = useState(() => readParam(searchParams, "type"));
  const [deliveryMode, setDeliveryMode] = useState(() => readParam(searchParams, "deliveryMode"));
  const [city, setCity] = useState(() => readParam(searchParams, "city"));
  const [district, setDistrict] = useState(() => readParam(searchParams, "district"));
  const [lat, setLat] = useState(() => readParam(searchParams, "lat"));
  const [lng, setLng] = useState(() => readParam(searchParams, "lng"));
  const [radiusKm, setRadiusKm] = useState(() => readParam(searchParams, "radiusKm") || "25");
  const [geoError, setGeoError] = useState<string | null>(null);
  const [geoBusy, setGeoBusy] = useState(false);
  const [minPrice, setMinPrice] = useState(() => readParam(searchParams, "minPrice"));
  const [maxPrice, setMaxPrice] = useState(() => readParam(searchParams, "maxPrice"));
  const [sort, setSort] = useState(() => readParam(searchParams, "sort") || "newest");
  const [page, setPage] = useState(() => {
    const p = Number(readParam(searchParams, "page") || "1");
    return Number.isFinite(p) && p > 0 ? Math.floor(p) : 1;
  });

  const dq = useDebouncedValue(q, 350);
  const dCity = useDebouncedValue(city, 350);
  const dDistrict = useDebouncedValue(district, 350);
  const dMin = useDebouncedValue(minPrice, 350);
  const dMax = useDebouncedValue(maxPrice, 350);

  const lastAppliedUrlRef = useRef<string>(searchParamsString);

  // Sync state when URL changes (back/forward / shared link navigation)
  useEffect(() => {
    if (lastAppliedUrlRef.current === searchParamsString) return;
    const sp = new URLSearchParams(searchParamsString);
    setQ(readParam(sp, "q"));
    setCategory(readParam(sp, "category"));
    setType(readParam(sp, "type"));
    setDeliveryMode(readParam(sp, "deliveryMode"));
    setCity(readParam(sp, "city"));
    setDistrict(readParam(sp, "district"));
    setLat(readParam(sp, "lat"));
    setLng(readParam(sp, "lng"));
    setRadiusKm(readParam(sp, "radiusKm") || "25");
    setMinPrice(readParam(sp, "minPrice"));
    setMaxPrice(readParam(sp, "maxPrice"));
    setSort(readParam(sp, "sort") || "newest");
    const p = Number(readParam(sp, "page") || "1");
    setPage(Number.isFinite(p) && p > 0 ? Math.floor(p) : 1);
    lastAppliedUrlRef.current = searchParamsString;
  }, [searchParamsString]);

  useEffect(() => {
    void listCategories().then(setCategories).catch(() => setCategories([]));
  }, []);

  useEffect(() => {
    if (!user) { setSavedSearches([]); return; }
    let cancelled = false;
    void fetch("/api/saved-searches", { cache: "no-store" })
      .then(async (r) => { const d = await r.json().catch(() => null); if (!cancelled && r.ok) setSavedSearches(Array.isArray(d) ? (d as SavedSearch[]) : []); })
      .catch(() => { if (!cancelled) setSavedSearches([]); });
    return () => { cancelled = true; };
  }, [user]);

  const currentFilters = () => {
    const f: SavedSearch["filters"] = {};
    if (dq.trim()) f.q = dq.trim();
    if (category) f.category = category;
    if (type) f.type = type;
    if (deliveryMode) f.deliveryMode = deliveryMode;
    if (dCity.trim()) f.city = dCity.trim();
    if (dDistrict.trim()) f.district = dDistrict.trim();
    if (dMin.trim()) f.minPrice = Number(dMin);
    if (dMax.trim()) f.maxPrice = Number(dMax);
    if (lat && lng) { f.lat = Number(lat); f.lng = Number(lng); f.radiusKm = Number(radiusKm) || 25; }
    return f;
  };

  const saveCurrentSearch = async () => {
    setSaveBusy(true);
    setSavedError(null);
    try {
      const res = await fetch("/api/saved-searches", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: saveName.trim() || undefined, filters: currentFilters(), alertEnabled: false }) });
      const d = await res.json().catch(() => null);
      if (!res.ok) throw new Error((d as { message?: string } | null)?.message ?? "Failed to save search");
      setSavedSearches((prev) => [d as SavedSearch, ...prev]);
      setSaveName("");
    } catch (e) {
      setSavedError(e instanceof Error ? e.message : "Failed to save search");
    } finally {
      setSaveBusy(false);
    }
  };

  const applySavedSearch = (s: SavedSearch) => {
    const f = s.filters || {};
    setQ(f.q ?? ""); setCategory(f.category ?? ""); setType(f.type ?? ""); setDeliveryMode(f.deliveryMode ?? "");
    setCity(f.city ?? ""); setDistrict(f.district ?? "");
    setMinPrice(f.minPrice !== undefined ? String(f.minPrice) : ""); setMaxPrice(f.maxPrice !== undefined ? String(f.maxPrice) : "");
    setLat(f.lat !== undefined ? String(f.lat) : ""); setLng(f.lng !== undefined ? String(f.lng) : "");
    setRadiusKm(f.radiusKm !== undefined ? String(f.radiusKm) : "25");
    setPage(1);
  };

  const toggleSavedAlert = async (s: SavedSearch) => {
    setSavedError(null);
    try {
      const res = await fetch(`/api/saved-searches/${s.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ alertEnabled: !s.alertEnabled }) });
      const d = await res.json().catch(() => null);
      if (!res.ok) throw new Error((d as { message?: string } | null)?.message ?? "Failed to update alert");
      setSavedSearches((prev) => prev.map((x) => (x.id === s.id ? (d as SavedSearch) : x)));
    } catch (e) {
      setSavedError(e instanceof Error ? e.message : "Failed to update alert");
    }
  };

  const deleteSavedSearch = async (s: SavedSearch) => {
    setSavedError(null);
    try {
      const res = await fetch(`/api/saved-searches/${s.id}`, { method: "DELETE" });
      if (!res.ok) { const d = await res.json().catch(() => null); throw new Error((d as { message?: string } | null)?.message ?? "Failed to delete saved search"); }
      setSavedSearches((prev) => prev.filter((x) => x.id !== s.id));
    } catch (e) {
      setSavedError(e instanceof Error ? e.message : "Failed to delete saved search");
    }
  };

  // Reset page when filters change (but not when page itself is the only change)
  const filterKey = useMemo(() => JSON.stringify([dq, category, type, deliveryMode, dCity, dDistrict, lat, lng, radiusKm, dMin, dMax, sort]), [dq, category, type, deliveryMode, dCity, dDistrict, lat, lng, radiusKm, dMin, dMax, sort]);
  const prevFilterKeyRef = useRef(filterKey);
  useEffect(() => {
    if (prevFilterKeyRef.current !== filterKey) {
      prevFilterKeyRef.current = filterKey;
      setPage(1);
    }
  }, [filterKey]);

  // Push state to URL
  useEffect(() => {
    const sp = new URLSearchParams();
    if (dq.trim()) sp.set("q", dq.trim());
    if (category) sp.set("category", category);
    if (type) sp.set("type", type);
    if (deliveryMode) sp.set("deliveryMode", deliveryMode);
    if (dCity.trim()) sp.set("city", dCity.trim());
    if (dDistrict.trim()) sp.set("district", dDistrict.trim());
    if (lat) sp.set("lat", lat);
    if (lng) sp.set("lng", lng);
    if (lat && lng && radiusKm !== "25") sp.set("radiusKm", radiusKm);
    if (dMin.trim()) sp.set("minPrice", dMin.trim());
    if (dMax.trim()) sp.set("maxPrice", dMax.trim());
    if (sort && sort !== "newest") sp.set("sort", sort);
    if (page > 1) sp.set("page", String(page));
    const next = sp.toString();
    if (next === lastAppliedUrlRef.current) return;
    lastAppliedUrlRef.current = next;
    router.replace(next ? `${pathname}?${next}` : pathname, { scroll: false });
  }, [dq, category, type, deliveryMode, dCity, dDistrict, lat, lng, radiusKm, dMin, dMax, sort, page, pathname, router]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    void listServices({ q: dq, category, type, deliveryMode, city: dCity, district: dDistrict, lat: lat || undefined, lng: lng || undefined, radiusKm: lat && lng ? radiusKm : undefined, minPrice: dMin, maxPrice: dMax, sort, page: String(page), limit: "12" })
      .then((res) => { if (!cancelled) setData(res); })
      .catch((e: unknown) => { if (!cancelled) setError(e instanceof Error ? e.message : "Failed to load services"); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [dq, category, type, deliveryMode, dCity, dDistrict, lat, lng, radiusKm, dMin, dMax, sort, page]);

  const totalPages = data?.meta.totalPages ?? 1;
  const activeFilters = useMemo(() => [dq, category, type, deliveryMode, dCity, dDistrict, lat && lng ? "near" : "", dMin, dMax].filter(Boolean).length, [dq, category, type, deliveryMode, dCity, dDistrict, lat, lng, dMin, dMax]);

  const useMyLocation = () => {
    setGeoError(null);
    if (!("geolocation" in navigator)) { setGeoError("Location is not available in this browser."); return; }
    setGeoBusy(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => { setLat(pos.coords.latitude.toFixed(5)); setLng(pos.coords.longitude.toFixed(5)); setGeoBusy(false); },
      () => { setGeoError("Could not get your location. Check browser permission and try again, or search by city/district."); setGeoBusy(false); },
      { enableHighAccuracy: false, timeout: 10000 },
    );
  };

  return (
    <main className="min-h-screen bg-background">
      <SiteHeader />
      <div className="container-page py-8 sm:py-10">
        <div className="mb-8 rounded-2xl border border-border bg-white p-6 sm:p-8">
          <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="section-kicker">Marketplace</p>
            <h1 className="mt-2 text-4xl font-bold tracking-tight text-navy sm:text-5xl">Find the right service</h1>
            <p className="section-desc">Browse trusted digital and physical services from SkillBridge freelancers.</p>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" asChild><Link href="/">Home</Link></Button>
            <Button asChild><Link href="/register">Join SkillBridge</Link></Button>
          </div>
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-[280px_1fr]">
          <aside className="space-y-4">
            <AiSearchBox />
            <Card>
              <CardContent className="space-y-4 p-5">
                <div className="space-y-2">
                  <Label htmlFor="q">Search</Label>
                  <Input id="q" placeholder="Search services..." value={q} onChange={(e) => setQ(e.target.value)} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="category">Category</Label>
                  <select id="category" className="flex h-10 w-full rounded-lg border border-border bg-white px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" value={category} onChange={(e) => setCategory(e.target.value)}>
                    <option value="">All categories</option>
                    {categories.map((c) => <option key={c.id} value={c.slug}>{c.name}</option>)}
                  </select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="type">Service type</Label>
                  <select id="type" className="flex h-10 w-full rounded-lg border border-border bg-white px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" value={type} onChange={(e) => setType(e.target.value)}>
                    <option value="">All types</option>
                    <option value="DIGITAL">Digital</option>
                    <option value="PHYSICAL">Physical</option>
                  </select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="deliveryMode">Delivery mode</Label>
                  <select id="deliveryMode" className="flex h-10 w-full rounded-lg border border-border bg-white px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" value={deliveryMode} onChange={(e) => setDeliveryMode(e.target.value)}>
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
                <div className="space-y-2">
                  <Label htmlFor="district">District</Label>
                  <Input id="district" placeholder="e.g. Mirpur" value={district} onChange={(e) => setDistrict(e.target.value)} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="radiusKm">Near me (radius)</Label>
                  <div className="flex gap-2">
                    <select id="radiusKm" className="flex h-10 w-full rounded-lg border border-border bg-white px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" value={radiusKm} onChange={(e) => setRadiusKm(e.target.value)}>
                      <option value="10">Within 10 km</option>
                      <option value="25">Within 25 km</option>
                      <option value="50">Within 50 km</option>
                      <option value="100">Within 100 km</option>
                    </select>
                  </div>
                  <Button type="button" variant="outline" className="w-full" disabled={geoBusy} onClick={useMyLocation}>{geoBusy ? "Locating…" : lat && lng ? "Update my location" : "Use my location"}</Button>
                  {lat && lng ? <p className="text-xs text-muted-foreground">Searching within {radiusKm} km of your location. Coordinates are used for matching only and are not stored. <button type="button" className="underline" onClick={() => { setLat(""); setLng(""); }}>Clear</button></p> : null}
                  {geoError ? <Alert variant="destructive">{geoError}</Alert> : null}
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
                  <select id="sort" className="flex h-10 w-full rounded-lg border border-border bg-white px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" value={sort} onChange={(e) => setSort(e.target.value)}>
                    <option value="newest">Newest</option>
                    <option value="price_asc">Price: low to high</option>
                    <option value="price_desc">Price: high to low</option>
                  </select>
                </div>
                <Button variant="outline" className="w-full" onClick={() => { setQ(""); setCategory(""); setType(""); setDeliveryMode(""); setCity(""); setDistrict(""); setLat(""); setLng(""); setRadiusKm("25"); setMinPrice(""); setMaxPrice(""); setSort("newest"); setPage(1); }}>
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

            {user ? (
              <Card>
                <CardContent className="space-y-3 p-5">
                  <p className="text-navy text-sm font-semibold">Saved searches</p>
                  <p className="text-xs text-muted-foreground">Keep this filter set and get an alert when a matching service is approved.</p>
                  {savedError ? <Alert variant="destructive">{savedError}</Alert> : null}
                  <div className="flex gap-2">
                    <Input value={saveName} onChange={(e) => setSaveName(e.target.value)} placeholder="Name (optional)" maxLength={120} aria-label="Saved search name" />
                    <Button size="sm" onClick={() => void saveCurrentSearch()} disabled={saveBusy}>{saveBusy ? "Saving..." : "Save"}</Button>
                  </div>
                  {savedSearches.length === 0 ? (
                    <p className="text-xs text-muted-foreground">No saved searches yet.</p>
                  ) : (
                    <ul className="space-y-2">
                      {savedSearches.map((s) => (
                        <li key={s.id} className="rounded-lg border border-border bg-slate-50 p-3">
                          <p className="text-sm font-medium text-navy">{s.name || summarizeSavedSearch(s)}</p>
                          {s.name ? <p className="mt-0.5 text-xs text-muted-foreground">{summarizeSavedSearch(s)}</p> : null}
                          <div className="mt-2 flex flex-wrap items-center gap-2">
                            <Button size="sm" variant="outline" onClick={() => applySavedSearch(s)}>Apply</Button>
                            <label className="flex items-center gap-1.5 text-xs font-medium text-navy">
                              <input type="checkbox" checked={s.alertEnabled} onChange={() => void toggleSavedAlert(s)} className="h-3.5 w-3.5" />
                              Alerts
                            </label>
                            <button type="button" className="ml-auto text-xs font-medium text-red-600 underline" onClick={() => void deleteSavedSearch(s)}>Delete</button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </CardContent>
              </Card>
            ) : null}
          </aside>

          <section className="space-y-4" aria-label="Service results">
            <h2 className="sr-only">Available services</h2>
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

export default function ServicesPage(): React.JSX.Element {
  return (
    <Suspense fallback={<main className="min-h-screen bg-background"><SiteHeader /><div className="container-page py-8 text-sm text-muted-foreground">Loading services...</div><SiteFooter /></main>}>
      <ServicesPageContent />
    </Suspense>
  );
}
