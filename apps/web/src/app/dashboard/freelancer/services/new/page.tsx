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
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-electric-blue text-sm font-semibold uppercase tracking-[0.18em]">Freelancer</p>
            <h1 className="text-navy mt-2 text-3xl font-bold tracking-tight">Create a service</h1>
            <p className="text-muted-foreground mt-2 text-sm leading-6">Your listing will be reviewed by an admin before it becomes public.</p>
          </div>
          <Button variant="outline" asChild><Link href="/dashboard/freelancer/services">Back</Link></Button>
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
