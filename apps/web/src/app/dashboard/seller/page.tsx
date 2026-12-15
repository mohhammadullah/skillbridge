"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { RequireAuth } from "@/components/auth/require-auth";
import { Alert } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useDashboardCapabilities } from "../capabilities";

const links = [
  { href: "/dashboard/seller/products", label: "Products", desc: "Create and manage product listings" },
  { href: "/dashboard/seller/orders", label: "Orders", desc: "Track and update seller orders" },
  { href: "/dashboard/seller/earnings", label: "Earnings", desc: "Balance and payout requests" },
];

type Analytics = {
  currency: string;
  lowStockThreshold: number;
  activeProducts: number;
  ordersByStatus: Record<string, number>;
  awaitingFulfillment: { real: number; test: number };
  processing: number;
  earningsReal: { grossCents: number; platformFeeCents: number; netCents: number; reversedCents: number; netAfterReversalsCents: number; settlements: number };
  earningsTest: { grossCents: number; platformFeeCents: number; netCents: number; reversedCents: number; netAfterReversalsCents: number; settlements: number };
  lowStock: Array<{ id: string; title: string; slug: string; status: string; stockQuantity: number; priceCents: number; currency: string }>;
  topProductsReal: Array<{ productId: string; title: string; unitsSold: number; revenueCents: number; orderLines: number }>;
  topProductsTest: Array<{ productId: string; title: string; unitsSold: number; revenueCents: number; orderLines: number }>;
};

function money(minor: number, currency: string) {
  try {
    return new Intl.NumberFormat("en-BD", { style: "currency", currency, maximumFractionDigits: 2 }).format(minor / 100);
  } catch {
    return `${currency} ${(minor / 100).toFixed(2)}`;
  }
}

export default function SellerHome() {
  const { seller, refresh } = useDashboardCapabilities();
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ displayName: "", description: "", phone: "", email: "" });

  const register = async () => {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/sellers/register", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          displayName: form.displayName.trim(),
          description: form.description.trim() || undefined,
          phone: form.phone.trim() || undefined,
          email: form.email.trim() || undefined,
        }),
      });
      const data = (await res.json().catch(() => null)) as { message?: string } | null;
      if (!res.ok) throw new Error(data?.message ?? "Failed to create seller profile.");
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to create seller profile.");
    } finally {
      setSaving(false);
    }
  };

  const loading = seller.status === "loading";
  const missing = seller.status === "missing";
  const unknown = seller.status === "unknown";
  const profile = seller.status === "present" ? seller.profile : null;

  const [analytics, setAnalytics] = useState<Analytics | null>(null);
  const [analyticsErr, setAnalyticsErr] = useState<string | null>(null);
  const loadAnalytics = useCallback(async () => {
    try {
      const res = await fetch("/api/seller/analytics/me", { cache: "no-store" });
      const data = (await res.json().catch(() => null)) as (Analytics & { message?: string }) | null;
      if (!res.ok) throw new Error(data?.message ?? "Failed to load analytics.");
      setAnalytics(data as Analytics);
      setAnalyticsErr(null);
    } catch (e) {
      setAnalyticsErr(e instanceof Error ? e.message : "Failed to load analytics.");
    }
  }, []);

  useEffect(() => {
    if (profile) void loadAnalytics();
  }, [profile, loadAnalytics]);

  return (
    <RequireAuth roles={["FREELANCER", "ADMIN"]}>
      <div className="space-y-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Seller</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy sm:text-4xl">Seller dashboard</h1>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">Manage products, orders, and seller earnings from one place.</p>
        </div>

        {error ? <Alert variant="destructive">{error}</Alert> : null}
        {unknown ? <Alert variant="destructive">Could not confirm seller profile status. Please refresh and try again.</Alert> : null}
        {loading ? <Skeleton className="h-28 rounded-2xl border border-border" /> : null}

        {!loading && missing ? (
          <Card>
            <CardHeader>
              <CardTitle as="h2" className="text-lg">Set up your seller profile</CardTitle>
              <CardDescription>Seller capability is available to eligible freelancer accounts. Create your seller profile to start listing products.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2 sm:col-span-2">
                  <Label htmlFor="displayName">Display name</Label>
                  <Input id="displayName" value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} placeholder="Your shop or seller name" />
                </div>
                <div className="space-y-2 sm:col-span-2">
                  <Label htmlFor="description">Description (optional)</Label>
                  <Input id="description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="What do you sell?" />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="phone">Phone (optional)</Label>
                  <Input id="phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="email">Contact email (optional)</Label>
                  <Input id="email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
                </div>
              </div>
              <Button onClick={() => void register()} disabled={saving || form.displayName.trim().length < 2}>
                {saving ? "Creating profile..." : "Create seller profile"}
              </Button>
            </CardContent>
          </Card>
        ) : null}

        {!loading && profile ? (
          <>
            <Card>
              <CardHeader>
                <CardTitle as="h2" className="text-lg">Seller profile active</CardTitle>
                <CardDescription>{profile.displayName}{profile.status ? ` · Status: ${profile.status}` : ""}</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-3">
                <Button asChild><Link href="/dashboard/seller/products/new">New product</Link></Button>
                <Button variant="outline" asChild><Link href="/dashboard/seller/products">Products</Link></Button>
                <Button variant="outline" asChild><Link href="/dashboard/seller/orders">Orders</Link></Button>
                <Button variant="outline" asChild><Link href="/dashboard/seller/earnings">Earnings</Link></Button>
              </CardContent>
            </Card>
            {analyticsErr ? <Alert variant="destructive">{analyticsErr}</Alert> : null}
            {analytics ? (
              <div className="space-y-4">
                <h2 className="text-xl font-semibold text-navy">At a glance</h2>
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                  <Card><CardContent className="p-5">
                    <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Awaiting fulfillment</p>
                    <p className="mt-2 text-3xl font-bold text-navy">{analytics.awaitingFulfillment.real}</p>
                    <p className="mt-1 text-sm text-muted-foreground">Paid orders to ship{analytics.awaitingFulfillment.test > 0 ? ` · +${analytics.awaitingFulfillment.test} test-mode` : ""}</p>
                  </CardContent></Card>
                  <Card><CardContent className="p-5">
                    <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Processing</p>
                    <p className="mt-2 text-3xl font-bold text-navy">{analytics.processing}</p>
                    <p className="mt-1 text-sm text-muted-foreground">Orders in progress</p>
                  </CardContent></Card>
                  <Card><CardContent className="p-5">
                    <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Active products</p>
                    <p className="mt-2 text-3xl font-bold text-navy">{analytics.activeProducts}</p>
                    <p className="mt-1 text-sm text-muted-foreground">{analytics.lowStock.length} low stock (≤{analytics.lowStockThreshold})</p>
                  </CardContent></Card>
                  <Card><CardContent className="p-5">
                    <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Real earnings (net)</p>
                    <p className="mt-2 text-3xl font-bold text-navy">{money(analytics.earningsReal.netAfterReversalsCents, analytics.currency)}</p>
                    <p className="mt-1 text-sm text-muted-foreground">Gross {money(analytics.earningsReal.grossCents, analytics.currency)} · fee {money(analytics.earningsReal.platformFeeCents, analytics.currency)}{analytics.earningsReal.reversedCents > 0 ? ` · reversals ${money(analytics.earningsReal.reversedCents, analytics.currency)}` : ""}</p>
                    {analytics.earningsTest.settlements > 0 ? <p className="mt-1 text-xs font-medium text-warning">TEST-mode settlements excluded: {money(analytics.earningsTest.netAfterReversalsCents, analytics.currency)} ({analytics.earningsTest.settlements})</p> : null}
                  </CardContent></Card>
                </div>
                <div className="grid gap-4 xl:grid-cols-2">
                  <Card>
                    <CardHeader><CardTitle className="text-base">Low stock</CardTitle><CardDescription>Active products at or below {analytics.lowStockThreshold} units.</CardDescription></CardHeader>
                    <CardContent className="space-y-2">
                      {analytics.lowStock.length === 0 ? <p className="text-sm text-muted-foreground">Nothing low — all active products are above the threshold.</p> : null}
                      {analytics.lowStock.map((p) => (
                        <Link key={p.id} href={`/dashboard/seller/products/${p.id}`} className="flex items-center justify-between gap-3 rounded-xl border border-border p-3">
                          <span className="text-sm font-medium text-navy">{p.title}</span>
                          <span className={`text-xs font-semibold ${p.stockQuantity === 0 ? "text-red-700" : "text-warning"}`}>{p.stockQuantity} left · {p.status}</span>
                        </Link>
                      ))}
                    </CardContent>
                  </Card>
                  <Card>
                    <CardHeader><CardTitle className="text-base">Best sellers (real sales)</CardTitle><CardDescription>Units sold on settled real orders. Test-mode sales are never counted here.</CardDescription></CardHeader>
                    <CardContent className="space-y-2">
                      {analytics.topProductsReal.length === 0 ? <p className="text-sm text-muted-foreground">No settled real sales yet.{analytics.topProductsTest.length > 0 ? ` (${analytics.topProductsTest.reduce((s, p) => s + p.unitsSold, 0)} test-mode units excluded)` : ""}</p> : null}
                      {analytics.topProductsReal.map((p) => (
                        <div key={p.productId} className="flex items-center justify-between gap-3 rounded-xl border border-border p-3">
                          <span className="text-sm font-medium text-navy">{p.title}</span>
                          <span className="text-xs text-muted-foreground">{p.unitsSold} sold · {money(p.revenueCents, analytics.currency)}</span>
                        </div>
                      ))}
                    </CardContent>
                  </Card>
                </div>
              </div>
            ) : null}
            <div>
              <h2 className="text-xl font-semibold text-navy">Your areas</h2>
              <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {links.map((i) => (
                  <Link key={i.href} href={i.href} className="card-lift group rounded-2xl border border-border bg-card p-5 shadow-sm">
                    <p className="font-semibold text-navy group-hover:text-primary">{i.label}</p>
                    <p className="mt-1.5 text-sm leading-6 text-muted-foreground">{i.desc}</p>
                  </Link>
                ))}
              </div>
            </div>
          </>
        ) : null}
      </div>
    </RequireAuth>
  );
}
