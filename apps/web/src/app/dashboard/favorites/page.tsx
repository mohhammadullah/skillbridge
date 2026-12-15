"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { FavoriteButton, invalidateFavoritesCache, type FavoriteTargetType } from "@/components/favorite-button";

type FavItem = {
  id: string;
  targetType: FavoriteTargetType;
  targetId: string;
  createdAt: string;
  target: Record<string, unknown> | null;
};

function money(minor: number, currency: string) {
  try {
    return new Intl.NumberFormat("en-BD", { style: "currency", currency, maximumFractionDigits: 2 }).format(minor / 100);
  } catch {
    return `${currency} ${(minor / 100).toFixed(2)}`;
  }
}

function targetTitle(item: FavItem): string {
  const t = item.target ?? {};
  if (item.targetType === "SERVICE" || item.targetType === "PRODUCT" || item.targetType === "APPOINTMENT_SERVICE") return String(t.title ?? "Untitled");
  if (item.targetType === "PROVIDER") return String(t.name ?? "Provider");
  return String(t.name ?? "Business");
}

function targetHref(item: FavItem): string {
  const t = item.target ?? {};
  switch (item.targetType) {
    case "SERVICE": return `/services/${String(t.slug)}`;
    case "PRODUCT": return `/products/${item.targetId}`;
    case "APPOINTMENT_SERVICE": return `/appointments/${item.targetId}`;
    case "PROVIDER": return `/providers/${item.targetId}`;
    case "LOCAL_BUSINESS": return `/local/${String(t.slug)}`;
  }
}

function targetMeta(item: FavItem): string {
  const t = item.target ?? {};
  if (item.targetType === "SERVICE") return `${money(Number(t.priceCents ?? 0), String(t.currency ?? "BDT"))}`;
  if (item.targetType === "PRODUCT") return `${money(Number(t.priceCents ?? 0), String(t.currency ?? "BDT"))} · ${Number(t.stockQuantity ?? 0)} in stock`;
  if (item.targetType === "APPOINTMENT_SERVICE") return `${money(Number(t.priceMinor ?? 0), String(t.currency ?? "BDT"))} · ${Number(t.durationMin ?? 0)} min`;
  if (item.targetType === "PROVIDER") return String(t.role ?? "");
  return [t.area, t.district].filter(Boolean).join(", ");
}

const SECTIONS: Array<{ type: FavoriteTargetType; title: string }> = [
  { type: "SERVICE", title: "Services" },
  { type: "PRODUCT", title: "Products" },
  { type: "APPOINTMENT_SERVICE", title: "Appointment services" },
  { type: "PROVIDER", title: "Providers" },
  { type: "LOCAL_BUSINESS", title: "Local businesses" },
];

export default function SavedItemsPage() {
  const [items, setItems] = useState<FavItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/favorites?limit=50", { cache: "no-store" });
      const data = (await res.json().catch(() => null)) as { items?: FavItem[]; message?: string } | null;
      if (!res.ok) throw new Error(data?.message ?? "Failed to load saved items");
      setItems(data?.items ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load saved items");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(); }, []);

  const remove = async (item: FavItem) => {
    try {
      const res = await fetch("/api/favorites", {
        method: "DELETE",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ targetType: item.targetType, targetId: item.targetId }),
      });
      if (!res.ok) throw new Error("Failed to remove");
      invalidateFavoritesCache();
      setItems((prev) => prev.filter((i) => i.id !== item.id));
    } catch {
      setError("Couldn't remove that item. Try again.");
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Shortlist</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy sm:text-4xl">Saved items</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">Services, products, appointment services, providers, and local businesses you saved. Items the owner unpublished disappear from this list.</p>
      </div>
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      {loading ? <div className="space-y-3">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-20 rounded-2xl border border-border" />)}</div> : null}
      {!loading && items.length === 0 ? (
        <Card><CardContent className="space-y-3 py-12 text-center">
          <p className="font-semibold text-navy">Nothing saved yet</p>
          <p className="text-sm text-muted-foreground">Tap the heart on any service, product, or provider to keep it here.</p>
          <div className="flex justify-center gap-2">
            <Button asChild><Link href="/services">Browse services</Link></Button>
            <Button variant="outline" asChild><Link href="/products">Browse products</Link></Button>
          </div>
        </CardContent></Card>
      ) : null}
      {SECTIONS.map(({ type, title }) => {
        const group = items.filter((i) => i.targetType === type);
        if (group.length === 0) return null;
        return (
          <section key={type} className="space-y-3">
            <h2 className="text-xl font-semibold text-navy">{title}</h2>
            {group.map((item) => (
              <Card key={item.id}><CardContent className="flex items-center justify-between gap-3 p-4">
                <div className="min-w-0">
                  <Link href={targetHref(item)} className="font-semibold text-navy hover:text-primary">{targetTitle(item)}</Link>
                  <p className="mt-0.5 text-sm text-muted-foreground">{targetMeta(item)}</p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <FavoriteButton targetType={item.targetType} targetId={item.targetId} label={targetTitle(item)} />
                  <Button size="sm" variant="outline" onClick={() => void remove(item)}>Remove</Button>
                </div>
              </CardContent></Card>
            ))}
          </section>
        );
      })}
    </div>
  );
}
