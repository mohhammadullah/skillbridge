"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { APP } from "@skillbridge/constants";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/components/auth/auth-provider";
import { cn } from "@/lib/utils";

const nav = [
  { href: "/services", label: "Services" },
  { href: "/projects", label: "Projects" },
  { href: "/products", label: "Products" },
  { href: "/appointments", label: "Appointments" },
  { href: "/local", label: "Local Businesses" },
];

export function SiteHeader(): React.JSX.Element {
  const { user, status } = useAuth();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement | null>(null);
  const isAuthLoading = status === "loading";

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        menuButtonRef.current?.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);
  return (
    <header className="sticky top-0 z-40 border-b border-border/70 bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/85">
      <div className="container-page flex h-16 items-center justify-between gap-4">
        <div className="flex items-center gap-8">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-navy text-sm font-bold text-white shadow-sm">SB</span>
            <span className="text-navy text-lg font-bold tracking-tight">{APP.name}</span>
          </Link>
          <nav aria-label="Main navigation" className="hidden items-center gap-1 lg:flex">
            {nav.map((item) => {
              const active = pathname === item.href || pathname.startsWith(item.href + "/");
              return (
                <Link key={item.href} href={item.href} className={cn("rounded-lg px-3 py-2 text-sm font-medium transition-colors", active ? "bg-slate-100 text-navy" : "text-muted-foreground hover:bg-muted hover:text-navy")}>
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>
        <div className="hidden items-center gap-2 md:flex">
          {isAuthLoading ? (
            <div className="h-9 w-24 animate-pulse rounded-lg bg-slate-100" aria-label="Loading session" />
          ) : user ? (
            <Button size="sm" asChild><Link href="/dashboard">Dashboard</Link></Button>
          ) : (
            <>
              <Button variant="ghost" size="sm" asChild><Link href="/login">Sign in</Link></Button>
              <Button size="sm" asChild><Link href="/register">Get started</Link></Button>
            </>
          )}
        </div>
        <button type="button" ref={menuButtonRef} className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-border text-navy hover:bg-muted md:hidden" aria-label="Toggle menu" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d={open ? "M6 6l12 12M18 6 6 18" : "M4 7h16M4 12h16M4 17h16"} /></svg>
        </button>
      </div>
      {open ? (
        <div className="border-t border-border bg-white md:hidden">
          <nav className="container-page flex flex-col py-3" aria-label="Mobile navigation">
            {nav.map((item) => {
              const active = pathname === item.href || pathname.startsWith(item.href + "/");
              return (
                <Link key={item.href} href={item.href} className={cn("rounded-lg px-2 py-2.5 text-sm font-medium", active ? "bg-slate-100 text-navy" : "text-muted-foreground hover:bg-muted hover:text-navy")} onClick={() => setOpen(false)}>
                  {item.label}
                </Link>
              );
            })}
            <div className="mt-3 flex gap-2 border-t border-border pt-3">
              {isAuthLoading ? (
                <div className="h-9 w-full animate-pulse rounded-lg bg-slate-100" aria-label="Loading session" />
              ) : user ? (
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
