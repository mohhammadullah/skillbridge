import Link from "next/link";
import type { ReactNode } from "react";
import { RequireAuth } from "@/components/auth/require-auth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export default function FreelancerDashboardPage(): ReactNode {
  return (
    <RequireAuth roles={["FREELANCER", "ADMIN"]}>
      <div className="space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-electric-blue text-sm font-semibold uppercase tracking-[0.18em]">Freelancer</p>
            <h1 className="text-navy mt-2 text-3xl font-bold tracking-tight">Freelancer workspace</h1>
            <p className="text-muted-foreground mt-2 max-w-2xl text-sm leading-6">
              Manage your service listings and prepare for customer requests.
            </p>
          </div>
          <Button asChild><Link href="/dashboard/freelancer/services">My services</Link></Button>
        </div>
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Services</CardTitle>
            <CardDescription>Create listings, manage details, and submit for admin approval.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-3">
            <Button asChild><Link href="/dashboard/freelancer/services/new">Create service</Link></Button>
            <Button variant="outline" asChild><Link href="/dashboard/freelancer/services">View my services</Link></Button>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Bookings & availability</CardTitle>
            <CardDescription>Set your schedule and manage customer booking requests.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-3">
            <Button asChild><Link href="/dashboard/freelancer/availability">Availability settings</Link></Button>
            <Button variant="outline" asChild><Link href="/dashboard/freelancer/bookings">Booking requests</Link></Button>`n            <Button variant="outline" asChild><Link href="/dashboard/freelancer/contracts">Contracts</Link></Button>`n            <Button variant="outline" asChild><Link href="/dashboard/freelancer/orders">Orders</Link></Button>
          </CardContent>
        </Card>
      </div>
    </RequireAuth>
  );
}
