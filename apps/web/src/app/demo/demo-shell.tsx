"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import type { AuthUser } from "@/lib/auth/types";

export function DemoShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const r = await fetch("/api/demo/auth/me", { cache: "no-store" });
        const d = await r.json().catch(() => null) as AuthUser | null;
        if (!cancelled) setUser(r.ok ? d : null);
      } catch { if (!cancelled) setUser(null); }
      finally { if (!cancelled) setChecked(true); }
    })();
    return () => { cancelled = true; };
  }, [pathname]);

  const logout = async () => {
    await fetch("/api/demo/auth/logout", { method: "POST" }).catch(() => null);
    setUser(null);
    router.push("/demo");
    router.refresh();
  };

  return (
    <div>
      <div className="border-b-2 border-amber-400 bg-amber-50" role="status">
        <div className="container-page flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
          <p className="text-sm font-extrabold tracking-wide text-amber-900 sm:text-base">
            STRIPE TEST MODE — NO REAL MONEY
          </p>
          <nav className="flex flex-wrap items-center gap-2 text-sm">
            <Link className="font-semibold text-amber-900 underline-offset-4 hover:underline" href="/demo">Demo home</Link>
            {user && <Link className="font-semibold text-amber-900 underline-offset-4 hover:underline" href="/demo/bookings">Demo bookings</Link>}
            {user?.role === "FREELANCER" && <Link className="font-semibold text-amber-900 underline-offset-4 hover:underline" href="/demo/earnings">Demo earnings</Link>}
            {checked && !user && <Link className="font-semibold text-amber-900 underline-offset-4 hover:underline" href="/demo/login">Demo sign in</Link>}
            {user && (
              <span className="flex items-center gap-2 text-amber-900">
                <span className="hidden sm:inline">{user.email} ({user.role})</span>
                <Button size="sm" variant="outline" onClick={() => void logout()}>Demo sign out</Button>
              </span>
            )}
          </nav>
        </div>
      </div>
      {children}
    </div>
  );
}
