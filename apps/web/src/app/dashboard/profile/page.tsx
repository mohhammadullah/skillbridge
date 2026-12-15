"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth/auth-provider";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

function roleLabel(role: string): string {
  return role.charAt(0) + role.slice(1).toLowerCase();
}

export default function DashboardProfilePage(): React.JSX.Element {
  const { user } = useAuth();
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    setName(user?.name ?? "");
  }, [user?.name]);

  const save = async () => {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const r = await fetch("/api/auth/me", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: name.trim() }) });
      const d = await r.json().catch(() => null) as { user?: { name?: string | null }; message?: string } | null;
      if (!r.ok) throw new Error(d?.message ?? "Failed to save profile");
      setName(d?.user?.name ?? name.trim());
      setNotice("Profile name updated.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to save profile");
    } finally { setSaving(false); }
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Account</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy sm:text-4xl">Profile</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">
          Your account details for this SkillBridge session. You can update your display name here; email and role changes require the supported account process.
        </p>
      </div>
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      {notice ? <Alert>{notice}</Alert> : null}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
        <Card>
          <CardHeader>
            <CardTitle as="h2">Account information</CardTitle>
            <CardDescription>Your display name is shown across bookings, orders and messages.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="grid gap-5 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="profile-name">Name</Label>
                <Input id="profile-name" value={name} maxLength={100} onChange={(e) => setName(e.target.value)} placeholder="Your name" />
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">Email</p>
                <p className="mt-2 text-sm font-medium text-navy break-all">{user?.email ?? "-"}</p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">Role</p>
                <p className="mt-2 text-sm font-medium text-navy">{user?.role ? roleLabel(user.role) : "-"}</p>
              </div>
            </div>
            <Button onClick={() => void save()} disabled={saving || !name.trim() || name.trim() === (user?.name ?? "")}>{saving ? "Saving..." : "Save name"}</Button>
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
              <p className="font-medium">Email and role cannot be changed here</p>
              <p className="mt-1 text-xs leading-5">For security, sign-in email and account role changes go through the supported account process.</p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle as="h2">Quick links</CardTitle>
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
