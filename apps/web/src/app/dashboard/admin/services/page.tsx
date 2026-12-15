"use client";

import { useEffect, useState } from "react";
import { approveService, listPendingServices, rejectService } from "@/lib/marketplace/client";
import type { Service } from "@/lib/marketplace/types";
import { RequireAuth } from "@/components/auth/require-auth";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/status-badge";

export default function AdminServicesPage(): React.JSX.Element {
  const [items, setItems] = useState<Service[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = async (): Promise<void> => {
    setLoading(true);
    setError(null);
    try {
      const res = await listPendingServices({ page: "1", limit: "50", sort: "newest" });
      setItems(res.items);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to load pending services");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(); }, []);

  const act = async (id: string, action: "approve" | "reject"): Promise<void> => {
    setBusyId(id);
    setError(null);
    try {
      if (action === "approve") await approveService(id);
      else await rejectService(id);
      setItems((prev) => prev.filter((s) => s.id !== id));
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : `Failed to ${action} service`);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <RequireAuth roles={["ADMIN"]}>
      <div className="space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Admin</p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy sm:text-4xl">Service moderation</h1>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">Review freelancer submissions before they become publicly visible.</p>
          </div>
          <div className="rounded-xl border border-border bg-card px-4 py-3 text-sm">
            <p className="text-muted-foreground">Pending</p>
            <p className="text-xl font-semibold text-navy">{loading ? "—" : items.length}</p>
          </div>
        </div>

        {error ? <Alert variant="destructive">{error}</Alert> : null}

        {loading ? (
          <div className="space-y-4">{Array.from({length:3}).map((_,i)=><div key={i} className="animate-pulse motion-reduce:animate-none rounded-2xl border bg-card p-6"><div className="h-5 w-1/3 rounded bg-muted" /><div className="mt-3 h-4 w-2/3 rounded bg-muted" /><div className="mt-2 h-4 w-full rounded bg-muted" /></div>)}</div>
        ) : null}

        {!loading && items.length === 0 ? (
          <Card><CardContent className="py-14 text-center"><p className="text-lg font-semibold text-navy">No pending services</p><p className="mt-2 text-sm leading-6 text-muted-foreground">New submissions will appear here for review.</p></CardContent></Card>
        ) : null}

        <div className="space-y-4">
          {items.map((service) => (
            <Card key={service.id} className="overflow-hidden">
              <CardContent className="p-0">
                <div className="flex flex-col gap-4 p-5 lg:flex-row lg:items-start lg:justify-between">
                  <div className="min-w-0 space-y-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-lg font-semibold text-navy">{service.title}</p>
                      <StatusBadge status="PENDING_APPROVAL">Pending approval</StatusBadge>
                    </div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                      <span>{service.category.name}</span>
                      <span>{service.type}</span>
                      <span>{service.deliveryMode}</span>
                      <span>{service.currency} {(service.priceCents / 100).toFixed(2)}</span>
                    </div>
                    <p className="text-sm text-muted-foreground">Owner: <span className="text-foreground">{service.owner.name ?? service.owner.id}</span></p>
                    <p className="line-clamp-3 text-sm leading-6 text-muted-foreground">{service.description}</p>
                    {service.locationCity || service.locationCountry ? <p className="text-xs text-muted-foreground">Location: {[service.locationCity, service.locationCountry].filter(Boolean).join(", ")}</p> : null}
                  </div>
                  <div className="flex shrink-0 flex-col gap-2 sm:flex-row lg:flex-col">
                    <Button size="sm" disabled={busyId === service.id} onClick={() => void act(service.id, "approve")}>{busyId === service.id ? "Working..." : "Approve"}</Button>
                    <Button size="sm" variant="outline" disabled={busyId === service.id} onClick={() => void act(service.id, "reject")}>Reject</Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    </RequireAuth>
  );
}
