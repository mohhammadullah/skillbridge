import type { ReactNode } from "react";
import { RequireAuth } from "@/components/auth/require-auth";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export default function FreelancerDashboardPage(): ReactNode {
  return (
    <RequireAuth roles={["FREELANCER", "ADMIN"]}>
      <div className="space-y-6">
        <div>
          <p className="text-electric-blue text-sm font-semibold uppercase tracking-[0.18em]">Freelancer</p>
          <h1 className="text-navy mt-2 text-3xl font-bold tracking-tight">Freelancer workspace</h1>
          <p className="text-muted-foreground mt-2 max-w-2xl text-sm leading-6">
            This protected area is reserved for freelancer accounts. Profile, proposals, and delivery tools will appear here in later phases.
          </p>
        </div>
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Next up</CardTitle>
            <CardDescription>Phase 2 establishes secure access for this workspace.</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="text-muted-foreground list-disc space-y-2 pl-5 text-sm">
              <li>Role-based access is active for your account.</li>
              <li>Session is managed with secure HttpOnly cookies.</li>
              <li>Freelancer tools will be added in upcoming phases.</li>
            </ul>
          </CardContent>
        </Card>
      </div>
    </RequireAuth>
  );
}
