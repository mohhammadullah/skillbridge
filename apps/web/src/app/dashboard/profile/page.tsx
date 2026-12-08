"use client";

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
        <p className="text-electric-blue text-sm font-semibold uppercase tracking-[0.18em]">Account</p>
        <h1 className="text-navy mt-2 text-3xl font-bold tracking-tight">Profile</h1>
        <p className="text-muted-foreground mt-2 max-w-3xl text-sm leading-6">
          Your account details for this SkillBridge session.
        </p>
      </div>

      <Card className="max-w-2xl">
        <CardHeader>
          <CardTitle>Account information</CardTitle>
          <CardDescription>Read-only account details currently available in SkillBridge.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div>
            <p className="text-muted-foreground text-xs font-semibold uppercase tracking-[0.16em]">Name</p>
            <p className="text-navy mt-1 text-sm font-medium">{user?.name ?? "Not set"}</p>
          </div>
          <div>
            <p className="text-muted-foreground text-xs font-semibold uppercase tracking-[0.16em]">Email</p>
            <p className="text-navy mt-1 text-sm font-medium">{user?.email ?? "-"}</p>
          </div>
          <div>
            <p className="text-muted-foreground text-xs font-semibold uppercase tracking-[0.16em]">Role</p>
            <p className="text-navy mt-1 text-sm font-medium">{user?.role ? roleLabel(user.role) : "-"}</p>
          </div>
          <p className="text-muted-foreground border-t pt-4 text-xs leading-5">
            Profile editing is not available yet. If you need account changes, contact support or an administrator.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
