"use client";

import Link from "next/link";
import { useState } from "react";
import { APP } from "@skillbridge/constants";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/components/auth/auth-provider";

const nav = [
  { href: "/services", label: "Services" },
  { href: "/projects", label: "Projects" },
  { href: "/products", label: "Products" },
  { href: "/appointments", label: "Appointments" },
  { href: "/local-businesses", label: "Local Businesses" },
];

export function SiteHeader(): React.JSX.Element {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  return (
    <header className="sticky top-0 z-40 border-b border-border/80 bg-white/90 backdrop-blur supports-[backdrop-filter]:bg-white/75">
      <div className="container-page flex h-16 items-center justify-between gap-4">
        <div className="flex items-center gap-8">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-navy text-sm font-bold text-white shadow-sm">SB</span>
            <span className="text-navy text-lg font-bold tracking-tight">{APP.name}</span>
          </Link>
          <nav aria-label="Main navigation" className="hidden items-center gap-1 lg:flex">
            {nav.map((item) => (
              <Link key={item.href} href={item.href} className="rounded-md px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-navy">
                {item.label}
              </Link>
            ))}
          </nav>
        </div>
        <div className="hidden items-center gap-2 md:flex">
          {user ? (
            <Button size="sm" asChild><Link href="/dashboard">Dashboard</Link></Button>
          ) : (
            <>
              <Button variant="ghost" size="sm" asChild><Link href="/login">Sign in</Link></Button>
              <Button size="sm" asChild><Link href="/register">Get started</Link></Button>
            </>
          )}
        </div>
        <button type="button" className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-border text-navy md:hidden" aria-label="Toggle menu" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          <span className="text-lg leading-none">{open ? "×" : "≡"}</span>
        </button>
      </div>
      {open ? (
        <div className="border-t border-border bg-white md:hidden">
          <nav className="container-page flex flex-col py-3" aria-label="Mobile navigation">
            {nav.map((item) => (
              <Link key={item.href} href={item.href} className="rounded-md px-2 py-2.5 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-navy" onClick={() => setOpen(false)}>
                {item.label}
              </Link>
            ))}
            <div className="mt-3 flex gap-2 border-t border-border pt-3">
              {user ? (
                <Button size="sm" asChild className="w-full"><Link href="/dashboard">Dashboard</Link></Button>
              ) : (
                <>
                  <Button variant="outline" size="sm" asChild className="flex-1"><Link href="/login">Sign in</Link></Button>
                  <Button size="sm" asChild className="flex-1"><Link href="/register">Get started</Link></Button>
                </>
              )}
            </div>
          </nav>
        </div>
      ) : null}
    </header>
  );
}
