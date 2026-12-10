"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

export default function DemoRegisterPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<"CUSTOMER" | "FREELANCER">("CUSTOMER");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      const r = await fetch("/api/demo/auth/register", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: name || undefined, email, password, role }) });
      const d = await r.json().catch(() => null) as { message?: string } | null;
      if (!r.ok) throw new Error(d?.message ?? "Demo registration failed");
      router.push("/demo/bookings");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Demo registration failed");
    } finally { setBusy(false); }
  };

  return (
    <div className="container-page py-10 sm:py-14">
      <Card className="mx-auto max-w-md">
        <CardHeader>
          <CardTitle>Create a demo account</CardTitle>
          <CardDescription>STRIPE TEST MODE — NO REAL MONEY. Stored only in the isolated test database; cannot sign in to the live marketplace.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {error ? <Alert variant="destructive">{error}</Alert> : null}
          <form className="space-y-3" onSubmit={(e) => void submit(e)}>
            <div>
              <label className="mb-1 block text-sm font-medium" htmlFor="demo-reg-name">Name</label>
              <Input id="demo-reg-name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium" htmlFor="demo-reg-email">Email</label>
              <Input id="demo-reg-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium" htmlFor="demo-reg-password">Password</label>
              <Input id="demo-reg-password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium" htmlFor="demo-reg-role">Role</label>
              <select id="demo-reg-role" className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={role} onChange={(e) => setRole(e.target.value as "CUSTOMER" | "FREELANCER")}>
                <option value="CUSTOMER">Customer</option>
                <option value="FREELANCER">Freelancer</option>
              </select>
            </div>
            <Button className="w-full" type="submit" disabled={busy}>{busy ? "Creating..." : "Create demo account"}</Button>
          </form>
          <p className="text-sm text-muted-foreground">Already have a demo account? <Link className="underline" href="/demo/login">Sign in</Link></p>
        </CardContent>
      </Card>
    </div>
  );
}
