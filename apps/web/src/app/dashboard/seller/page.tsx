"use client";

import Link from "next/link";
import { useState } from "react";
import { RequireAuth } from "@/components/auth/require-auth";
import { Alert } from "@/components/ui/alert";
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

  return (
    <RequireAuth roles={["FREELANCER", "ADMIN"]}>
      <div className="space-y-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-electric-blue">Seller</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy sm:text-4xl">Seller dashboard</h1>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">Manage products, orders, and seller earnings from one place.</p>
        </div>

        {error ? <Alert variant="destructive">{error}</Alert> : null}
        {unknown ? <Alert variant="destructive">Could not confirm seller profile status. Please refresh and try again.</Alert> : null}
        {loading ? <div className="h-28 animate-pulse rounded-2xl border bg-card" /> : null}

        {!loading && missing ? (
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Set up your seller profile</CardTitle>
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
                <CardTitle className="text-lg">Seller profile active</CardTitle>
                <CardDescription>{profile.displayName}{profile.status ? ` · Status: ${profile.status}` : ""}</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-3">
                <Button asChild><Link href="/dashboard/seller/products/new">New product</Link></Button>
                <Button variant="outline" asChild><Link href="/dashboard/seller/products">Products</Link></Button>
                <Button variant="outline" asChild><Link href="/dashboard/seller/orders">Orders</Link></Button>
                <Button variant="outline" asChild><Link href="/dashboard/seller/earnings">Earnings</Link></Button>
              </CardContent>
            </Card>
            <div>
              <h2 className="text-xl font-semibold text-navy">Your areas</h2>
              <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {links.map((i) => (
                  <Link key={i.href} href={i.href} className="group rounded-2xl border border-border bg-card p-5 shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md">
                    <p className="font-semibold text-navy group-hover:text-electric-blue">{i.label}</p>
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
