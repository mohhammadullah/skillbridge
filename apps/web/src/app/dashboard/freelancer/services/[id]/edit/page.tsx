"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { listMyServices, updateService } from "@/lib/marketplace/client";
import type { Service } from "@/lib/marketplace/types";
import { RequireAuth } from "@/components/auth/require-auth";
import { ServiceForm } from "@/components/marketplace/service-form";
import { Alert } from "@/components/ui/alert";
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
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-electric-blue text-sm font-semibold uppercase tracking-[0.18em]">Freelancer</p>
            <h1 className="text-navy mt-2 text-3xl font-bold tracking-tight">Edit service</h1>
            <p className="text-muted-foreground mt-2 text-sm leading-6">Changes will send the listing back for admin approval.</p>
          </div>
          <Button variant="outline" asChild><Link href="/dashboard/freelancer/services">Back</Link></Button>
        </div>
        {error ? <Alert variant="destructive">{error}</Alert> : null}
        {loading ? <p className="text-muted-foreground text-sm">Loading service...</p> : null}
        {!loading && service ? (
          <ServiceForm
            initial={service}
            submitLabel="Save changes"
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
