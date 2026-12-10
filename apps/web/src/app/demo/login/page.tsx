"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { DEMO_CUSTOMER, DEMO_FREELANCER } from "../demo-accounts";

function DemoLoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const next = searchParams.get("next")?.startsWith("/demo") ? searchParams.get("next") as string : "/demo/bookings";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      const r = await fetch("/api/demo/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password }) });
      const d = await r.json().catch(() => null) as { message?: string } | null;
      if (!r.ok) throw new Error(d?.message ?? "Demo sign-in failed");
      router.push(next);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Demo sign-in failed");
    } finally { setBusy(false); }
  };

  const quickFill = (a: { email: string; password: string }) => { setEmail(a.email); setPassword(a.password); setError(null); };

  return (
    <div className="container-page py-10 sm:py-14">
      <Card className="mx-auto max-w-md">
        <CardHeader>
          <CardTitle>Demo sign in</CardTitle>
          <CardDescription>STRIPE TEST MODE — NO REAL MONEY. Demo accounts only exist in the isolated test database.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {error ? <Alert variant="destructive">{error}</Alert> : null}
          <form className="space-y-3" onSubmit={(e) => void submit(e)}>
            <div>
              <label className="mb-1 block text-sm font-medium" htmlFor="demo-email">Email</label>
              <Input id="demo-email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium" htmlFor="demo-password">Password</label>
              <Input id="demo-password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
            </div>
            <Button className="w-full" type="submit" disabled={busy}>{busy ? "Signing in..." : "Sign in to demo"}</Button>
          </form>
          <div className="space-y-2 border-t border-border pt-4 text-sm">
            <p className="font-medium text-navy">Quick-fill a seeded demo account:</p>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => quickFill(DEMO_CUSTOMER)}>Demo Customer</Button>
              <Button type="button" variant="outline" size="sm" onClick={() => quickFill(DEMO_FREELANCER)}>Demo Freelancer</Button>
            </div>
            <p className="text-muted-foreground">Noisy neighbors don&apos;t exist here: real SkillBridge accounts cannot sign in to the demo.{" "}
              <Link className="underline" href="/demo/register">Create a demo account</Link>
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

export default function DemoLoginPage() {
  return <Suspense><DemoLoginForm /></Suspense>;
}
