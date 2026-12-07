import Link from "next/link";
import type { ReactNode } from "react";
import { RequireAuth } from "@/components/auth/require-auth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export default function CustomerDashboardPage(): ReactNode {
  return (
    <RequireAuth roles={["CUSTOMER", "ADMIN"]}>
      <div className="space-y-6">
        <div>
          <p className="text-electric-blue text-sm font-semibold uppercase tracking-[0.18em]">Customer</p>
          <h1 className="text-navy mt-2 text-3xl font-bold tracking-tight">Customer workspace</h1>
          <p className="text-muted-foreground mt-2 max-w-2xl text-sm leading-6">
            This protected area is reserved for customer accounts. Project posting and hiring features will appear here in later phases.
          </p>
        </div>
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Next up</CardTitle>
            <CardDescription>Phase 2 establishes secure access for this workspace.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <ul className="text-muted-foreground list-disc space-y-2 pl-5 text-sm">
              <li>Role-based access is active for your account.</li>
              <li>Session is managed with secure HttpOnly cookies.</li>
              <li>Browse services and request bookings.</li>
            </ul>
            <div className="flex flex-wrap gap-3">
              <Button asChild><Link href="/dashboard/customer/bookings">My bookings</Link></Button>
              <Button variant="outline" asChild><Link href="/services">Browse services</Link></Button>`n              <Button variant="outline" asChild><Link href="/dashboard/customer/contracts">Contracts</Link></Button>`n              <Button variant="outline" asChild><Link href="/dashboard/customer/orders">Orders</Link></Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </RequireAuth>
  );
}
