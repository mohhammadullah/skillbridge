import type { ReactNode } from "react";
import { RequireAuth } from "@/components/auth/require-auth";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export default function AdminDashboardPage(): ReactNode {
  return (
    <RequireAuth roles={["ADMIN"]}>
      <div className="space-y-6">
        <div>
          <p className="text-electric-blue text-sm font-semibold uppercase tracking-[0.18em]">Admin</p>
          <h1 className="text-navy mt-2 text-3xl font-bold tracking-tight">Admin workspace</h1>
          <p className="text-muted-foreground mt-2 max-w-2xl text-sm leading-6">
            This protected area is reserved for administrators. Administrative controls will be added in later phases.
          </p>
        </div>
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Access control</CardTitle>
            <CardDescription>Admin access is enforced by role.</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="text-muted-foreground list-disc space-y-2 pl-5 text-sm">
              <li>Public registration cannot create admin accounts.</li>
              <li>Admin-only routes require an authenticated ADMIN role.</li>
              <li>Sessions use HttpOnly cookies and server-side refresh handling.</li>
            </ul>
          </CardContent>
        </Card>
      </div>
    </RequireAuth>
  );
}
