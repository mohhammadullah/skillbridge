"use client";

import { useEffect, useState } from "react";
import { approveService, listPendingServices, rejectService } from "@/lib/marketplace/client";
import type { Service } from "@/lib/marketplace/types";
import { RequireAuth } from "@/components/auth/require-auth";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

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
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-electric-blue">Admin</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy">Pending service moderation</h1>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">Review freelancer submissions before they become publicly visible.</p>
        </div>

        {error ? <Alert variant="destructive">{error}</Alert> : null}
        {loading ? <p className="text-sm text-muted-foreground">Loading pending services...</p> : null}
        {!loading && items.length === 0 ? <Card><CardContent className="py-12 text-center"><p className="font-semibold text-navy">No pending services</p><p className="mt-2 text-sm leading-6 text-muted-foreground">New submissions will appear here for review.</p></CardContent></Card> : null}

        <div className="space-y-4">
          {items.map((service) => (
            <Card key={service.id}>
              <CardContent className="p-5">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                  <div className="min-w-0 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-lg font-semibold text-navy">{service.title}</p>
                      <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-medium text-amber-800">PENDING APPROVAL</span>
                    </div>
                    <p className="text-sm text-muted-foreground">{service.category.name} · {service.type} · {service.deliveryMode} · {service.currency} {(service.priceCents / 100).toFixed(2)}</p>
                    <p className="text-sm text-muted-foreground">Owner: {service.owner.name ?? service.owner.id}</p>
                    <p className="line-clamp-3 text-sm leading-6 text-muted-foreground">{service.description}</p>
                    {service.locationCity || service.locationCountry ? <p className="text-xs text-muted-foreground">Location: {[service.locationCity, service.locationCountry].filter(Boolean).join(", ")}</p> : null}
                  </div>
                  <div className="flex shrink-0 gap-2">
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
