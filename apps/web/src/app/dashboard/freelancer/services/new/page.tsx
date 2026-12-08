"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { createService } from "@/lib/marketplace/client";
import { RequireAuth } from "@/components/auth/require-auth";
import { ServiceForm } from "@/components/marketplace/service-form";
import { Button } from "@/components/ui/button";

export default function NewServicePage(): React.JSX.Element {
  const router = useRouter();
  return (
    <RequireAuth roles={["FREELANCER", "ADMIN"]}>
      <div className="space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-electric-blue">Freelancer</p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy sm:text-4xl">Create a service</h1>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">Your listing will be reviewed by an admin before it becomes public.</p>
          </div>
          <Button variant="outline" asChild><Link href="/dashboard/freelancer/services">Back to services</Link></Button>
        </div>
        <ServiceForm
          submitLabel="Submit for approval"
          onSubmit={async (payload) => {
            await createService(payload);
            router.push("/dashboard/freelancer/services");
            router.refresh();
          }}
        />
      </div>
    </RequireAuth>
  );
}
