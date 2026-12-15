"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { listMyServices, updateService } from "@/lib/marketplace/client";
import type { Service } from "@/lib/marketplace/types";
import { RequireAuth } from "@/components/auth/require-auth";
import { ServiceForm } from "@/components/marketplace/service-form";
import { Alert } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";

export default function EditServicePage(): React.JSX.Element {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const router = useRouter();
  const [service, setService] = useState<Service | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    void listMyServices({ page: "1", limit: "100", sort: "newest" })
      .then((res) => {
        if (cancelled) return;
        const found = res.items.find((s) => s.id === id) ?? null;
        setService(found);
        if (!found) setError("Service not found.");
      })
      .catch((e: unknown) => { if (!cancelled) setError(e instanceof Error ? e.message : "Failed to load service"); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [id]);

  return (
    <RequireAuth roles={["FREELANCER", "ADMIN"]}>
      <div className="space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Freelancer</p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy sm:text-4xl">Edit service</h1>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">Saving changes will resubmit the listing for admin review before it becomes public.</p>
          </div>
          <Button variant="outline" asChild><Link href="/dashboard/freelancer/services">Back to services</Link></Button>
        </div>
        {error ? <Alert variant="destructive">{error}</Alert> : null}
        {loading ? <Skeleton className="h-40 rounded-2xl border border-border" /> : null}
        {!loading && service ? (
          <ServiceForm
            submitLabel="Save and resubmit"
            initial={service}
            onSubmit={async (payload) => {
              await updateService(service.id, payload);
              router.push("/dashboard/freelancer/services");
              router.refresh();
            }}
          />
        ) : null}
      </div>
    </RequireAuth>
  );
}
