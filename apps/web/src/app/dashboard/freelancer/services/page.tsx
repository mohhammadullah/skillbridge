"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { deleteService, listMyServices } from "@/lib/marketplace/client";
import type { Service } from "@/lib/marketplace/types";
import { RequireAuth } from "@/components/auth/require-auth";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

function statusBadge(status: string): string {
  switch (status) {
    case "APPROVED": return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "PENDING_APPROVAL": return "bg-amber-50 text-amber-800 border-amber-200";
    case "REJECTED": return "bg-red-50 text-red-700 border-red-200";
    default: return "bg-muted text-muted-foreground border-border";
  }
}

export default function MyServicesPage(): React.JSX.Element {
  const [items, setItems] = useState<Service[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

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
    if (!confirm("Delete this service? This cannot be undone.")) return;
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
            <p className="text-electric-blue text-sm font-semibold uppercase tracking-[0.18em]">Freelancer</p>
            <h1 className="text-navy mt-2 text-3xl font-bold tracking-tight">My services</h1>
            <p className="text-muted-foreground mt-2 text-sm leading-6">Create and manage your service listings. New or edited services require admin approval before becoming public.</p>
          </div>
          <Button asChild><Link href="/dashboard/freelancer/services/new">Create service</Link></Button>
        </div>

        {error ? <Alert variant="destructive">{error}</Alert> : null}

        {loading ? <div className="text-muted-foreground text-sm">Loading services...</div> : null}

        {!loading && items.length === 0 ? (
          <Card><CardContent className="py-12 text-center"><p className="text-navy font-semibold">No services yet</p><p className="text-muted-foreground mt-2 text-sm">Create your first service to start reaching customers.</p></CardContent></Card>
        ) : null}

        <div className="space-y-3">
          {items.map((service) => (
            <Card key={service.id}>
              <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-navy font-semibold">{service.title}</p>
                    <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${statusBadge(service.status)}`}>{service.status.replaceAll("_", " ")}</span>
                  </div>
                  <p className="text-muted-foreground mt-1 text-sm">{service.category.name} · {service.type.toLowerCase()} · {service.currency} {(service.priceCents / 100).toFixed(2)}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {service.status === "APPROVED" ? <Button variant="outline" size="sm" asChild><Link href={`/services/${service.slug}`}>View</Link></Button> : null}
                  <Button variant="outline" size="sm" asChild><Link href={`/dashboard/freelancer/services/${service.id}/edit`}>Edit</Link></Button>
                  <Button variant="outline" size="sm" disabled={busyId === service.id} onClick={() => void onDelete(service.id)}>{busyId === service.id ? "Deleting..." : "Delete"}</Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    </RequireAuth>
  );
}
