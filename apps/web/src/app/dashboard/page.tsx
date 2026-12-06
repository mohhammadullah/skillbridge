"use client";

import Link from "next/link";
import { useAuth } from "@/components/auth/auth-provider";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

function roleLabel(role: string): string {
  return role.charAt(0) + role.slice(1).toLowerCase();
}

export default function DashboardPage(): React.JSX.Element {
  const { user } = useAuth();

  return (
    <div className="space-y-6">
      <div>
        <p className="text-electric-blue text-sm font-semibold uppercase tracking-[0.18em]">Workspace</p>
        <h1 className="text-navy mt-2 text-3xl font-bold tracking-tight">
          {user?.name ? `Welcome, ${user.name.split(" ")[0]}` : "Welcome to SkillBridge"}
        </h1>
        <p className="text-muted-foreground mt-2 max-w-2xl text-sm leading-6">
          Your account is active and your session is protected. Role-specific areas are available based on your permissions.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Account</CardTitle>
            <CardDescription>Your signed-in identity.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <p><span className="text-muted-foreground">Email:</span> <span className="text-foreground font-medium">{user?.email}</span></p>
            <p><span className="text-muted-foreground">Role:</span> <span className="text-foreground font-medium">{user ? roleLabel(user.role) : "—"}</span></p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Customer area</CardTitle>
            <CardDescription>For posting needs and managing work.</CardDescription>
          </CardHeader>
          <CardContent>
            {user?.role === "CUSTOMER" || user?.role === "ADMIN" ? (
              <Link href="/dashboard/customer" className="text-electric-blue text-sm font-medium hover:underline">Open customer workspace →</Link>
            ) : (
              <p className="text-muted-foreground text-sm">Available to customer accounts.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Freelancer area</CardTitle>
            <CardDescription>For services, requests, and delivery.</CardDescription>
          </CardHeader>
          <CardContent>
            {user?.role === "FREELANCER" || user?.role === "ADMIN" ? (
              <Link href="/dashboard/freelancer" className="text-electric-blue text-sm font-medium hover:underline">Open freelancer workspace →</Link>
            ) : (
              <p className="text-muted-foreground text-sm">Available to freelancer accounts.</p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
