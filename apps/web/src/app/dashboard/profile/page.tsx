"use client";

import Link from "next/link";
import { useAuth } from "@/components/auth/auth-provider";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

function roleLabel(role: string): string {
  return role.charAt(0) + role.slice(1).toLowerCase();
}

export default function DashboardProfilePage(): React.JSX.Element {
  const { user } = useAuth();

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-electric-blue">Account</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy sm:text-4xl">Profile</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">
          Your account details for this SkillBridge session. Sensitive account changes are not handled on this page.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
        <Card>
          <CardHeader>
            <CardTitle>Account information</CardTitle>
            <CardDescription>Read-only details currently available in your session.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">Name</p>
                <p className="mt-1 text-sm font-medium text-navy">{user?.name ?? "Not set"}</p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">Email</p>
                <p className="mt-1 text-sm font-medium text-navy break-all">{user?.email ?? "-"}</p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">Role</p>
                <p className="mt-1 text-sm font-medium text-navy">{user?.role ? roleLabel(user.role) : "-"}</p>
              </div>
            </div>
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
              <p className="font-medium">Profile editing not available here</p>
              <p className="mt-1 text-xs leading-5">This workspace currently shows account identity only. If you need account changes, use the supported support/admin process.</p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Quick links</CardTitle>
            <CardDescription>Common account-related areas.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <Link href="/dashboard/notifications" className="block rounded-xl border border-border px-4 py-3 font-medium text-navy hover:bg-muted/40">Notifications</Link>
            <Link href="/dashboard/messages" className="block rounded-xl border border-border px-4 py-3 font-medium text-navy hover:bg-muted/40">Messages</Link>
            <Link href="/dashboard" className="block rounded-xl border border-border px-4 py-3 font-medium text-navy hover:bg-muted/40">Dashboard home</Link>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
