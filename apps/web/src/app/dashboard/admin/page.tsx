"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

type Overview = {
  users: { total: number; customers: number; freelancers: number; admins: number };
  verifications: { pending: number };
  reports: { open: number };
  disputes: { active: number };
  reviews: { published: number };
  orders: { status: string; count: number }[];
  payments: { status: string; count: number; amountCents: number }[];
};

export default function AdminDashboardPage() {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { (async () => {
    try { const res = await fetch("/api/admin/overview", { cache: "no-store" }); const d = await res.json(); if (!res.ok) throw new Error((d as { message?: string })?.message ?? "Failed to load overview"); setData(d as Overview); }
    catch (e) { setError(e instanceof Error ? e.message : "Failed to load overview"); }
  })(); }, []);

  return (
    <div className="space-y-6">
      <div>
        <p className="text-electric-blue text-sm font-semibold uppercase tracking-[0.18em]">Admin</p>
        <h1 className="text-navy mt-2 text-3xl font-bold tracking-tight">Admin workspace</h1>
        <p className="text-muted-foreground mt-2 max-w-2xl text-sm leading-6">Real platform overview and moderation controls.</p>
      </div>
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      {data ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Users</p><p className="text-2xl font-bold text-navy">{data.users.total}</p><p className="text-xs text-muted-foreground mt-1">C {data.users.customers} · F {data.users.freelancers} · A {data.users.admins}</p></CardContent></Card>
          <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Pending verifications</p><p className="text-2xl font-bold text-navy">{data.verifications.pending}</p></CardContent></Card>
          <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Open reports</p><p className="text-2xl font-bold text-navy">{data.reports.open}</p></CardContent></Card>
          <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Active disputes</p><p className="text-2xl font-bold text-navy">{data.disputes.active}</p></CardContent></Card>
        </div>
      ) : <p className="text-sm text-muted-foreground">Loading overview...</p>}
      {data ? <Card><CardHeader><CardTitle className="text-lg">Operations snapshot</CardTitle><CardDescription>Trusted persisted records only.</CardDescription></CardHeader><CardContent className="text-sm text-muted-foreground space-y-1"><p>Published reviews: {data.reviews.published}</p><p>Orders: {data.orders.map((o) => `${o.status}:${o.count}`).join(" · ") || "No orders"}</p><p>Payments: {data.payments.map((p) => `${p.status}:${p.count} (${p.amountCents} minor units)`).join(" · ") || "No payments"}</p></CardContent></Card> : null}
      <Card><CardHeader><CardTitle className="text-lg">Moderation</CardTitle><CardDescription>Admin controls and audit history.</CardDescription></CardHeader><CardContent className="flex flex-wrap gap-3">
        <Button asChild><Link href="/dashboard/admin/services">Services</Link></Button>
        <Button asChild variant="outline"><Link href="/dashboard/admin/reviews">Reviews</Link></Button>
        <Button asChild variant="outline"><Link href="/dashboard/admin/reports">Reports</Link></Button>
        <Button asChild variant="outline"><Link href="/dashboard/admin/disputes">Disputes</Link></Button>
        <Button asChild variant="outline"><Link href="/dashboard/admin/verifications">Verifications</Link></Button>
        <Button asChild variant="outline"><Link href="/dashboard/admin/audit-logs">Audit logs</Link></Button>
      </CardContent></Card>
    </div>
  );
}
