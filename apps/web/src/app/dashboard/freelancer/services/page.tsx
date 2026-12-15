"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { deleteService, listMyServices } from "@/lib/marketplace/client";
import type { Service } from "@/lib/marketplace/types";
import { RequireAuth } from "@/components/auth/require-auth";
import { Alert } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/status-badge";
import { Dialog } from "@/components/ui/dialog";

export default function MyServicesPage(): React.JSX.Element {
  const [items, setItems] = useState<Service[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const load = async (): Promise<void> => {
    setLoading(true);
    setError(null);
    try {
      const res = await listMyServices({ page: "1", limit: "50", sort: "newest" });
      setItems(res.items);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to load services");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(); }, []);

  const onDelete = async (id: string): Promise<void> => {
    setBusyId(id);
    try {
      await deleteService(id);
      setItems((prev) => prev.filter((s) => s.id !== id));
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to delete service");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <RequireAuth roles={["FREELANCER", "ADMIN"]}>
      <div className="space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Freelancer</p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy sm:text-4xl">My services</h1>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">Create and manage your service listings. New or edited services require admin approval before becoming public.</p>
          </div>
          <div className="flex items-center gap-3">
            <div className="rounded-xl border border-border bg-card px-4 py-3 text-sm"><span className="text-muted-foreground">Total: </span><span className="font-semibold text-navy">{items.length}</span></div>
            <Button asChild><Link href="/dashboard/freelancer/services/new">Create service</Link></Button>
          </div>
        </div>
        {error ? <Alert variant="destructive">{error}</Alert> : null}
        {loading ? <div className="space-y-3">{Array.from({length:3}).map((_,i)=><Skeleton key={i} className="h-24 rounded-2xl border border-border" />)}</div> : null}
        {!loading && items.length === 0 ? (
          <Card><CardContent className="py-14 text-center"><p className="font-semibold text-navy">No services yet</p><p className="mt-2 text-sm text-muted-foreground">Create your first service to start reaching customers.</p><div className="mt-5"><Button asChild><Link href="/dashboard/freelancer/services/new">Create service</Link></Button></div></CardContent></Card>
        ) : null}
        <div className="space-y-3">
          {items.map((service) => (
            <Card key={service.id}>
              <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold text-navy">{service.title}</p>
                    <StatusBadge status={service.status} />
                  </div>
                  <p className="mt-1 text-sm text-muted-foreground">{service.category.name} · {service.type.toLowerCase()} · {service.currency} {(service.priceCents / 100).toFixed(2)}</p>
                </div>
                <div className="flex flex-wrap gap-2 shrink-0">
                  {service.status === "APPROVED" ? <Button variant="outline" size="sm" asChild><Link href={`/services/${service.slug}`}>View</Link></Button> : null}
                  <Button variant="outline" size="sm" asChild><Link href={`/dashboard/freelancer/services/${service.id}/edit`}>Edit</Link></Button>
                  <Button variant="outline" size="sm" disabled={busyId === service.id} onClick={() => setConfirmDeleteId(service.id)}>{busyId === service.id ? "Deleting..." : "Delete"}</Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
        <Dialog open={confirmDeleteId !== null} onClose={() => setConfirmDeleteId(null)} title="Delete this service?" description="This cannot be undone. Services with bookings are archived (hidden from the public catalog) instead of deleted, and their booking history is preserved." confirmLabel="Delete" confirmVariant="danger" onConfirm={() => { const id = confirmDeleteId; setConfirmDeleteId(null); if (id) void onDelete(id); }} />
      </div>
    </RequireAuth>
  );
}
