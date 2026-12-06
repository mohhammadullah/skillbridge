import Link from "next/link";
import type { ReactNode } from "react";
import { RequireAuth } from "@/components/auth/require-auth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export default function AdminDashboardPage(): ReactNode {
  return (
    <RequireAuth roles={["ADMIN"]}>
      <div className="space-y-6">
        <div>
          <p className="text-electric-blue text-sm font-semibold uppercase tracking-[0.18em]">Admin</p>
          <h1 className="text-navy mt-2 text-3xl font-bold tracking-tight">Admin workspace</h1>
          <p className="text-muted-foreground mt-2 max-w-2xl text-sm leading-6">
            Review marketplace submissions and keep quality standards high.
          </p>
        </div>
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Service moderation</CardTitle>
            <CardDescription>Approve or reject freelancer service submissions.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-3">
            <Button asChild><Link href="/dashboard/admin/services">Review pending services</Link></Button>
          </CardContent>
        </Card>
      </div>
    </RequireAuth>
  );
}
