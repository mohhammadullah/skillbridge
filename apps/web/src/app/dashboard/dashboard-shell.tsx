"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import { APP } from "@skillbridge/constants";
import { useAuth } from "@/components/auth/auth-provider";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { UserRole } from "@/lib/auth/types";

const NAV_ITEMS: ReadonlyArray<{ href: string; label: string; roles: readonly UserRole[] }> = [
  { href: "/dashboard", label: "Overview", roles: ["CUSTOMER", "FREELANCER", "ADMIN"] },
  { href: "/dashboard/customer", label: "Customer", roles: ["CUSTOMER", "ADMIN"] },
  { href: "/dashboard/customer/payments", label: "Payments", roles: ["CUSTOMER", "ADMIN"] },
  { href: "/dashboard/customer/reviews", label: "Reviews", roles: ["CUSTOMER", "ADMIN"] },
  { href: "/dashboard/customer/reports", label: "Reports", roles: ["CUSTOMER", "ADMIN"] },
  { href: "/dashboard/client/projects", label: "Projects", roles: ["CUSTOMER", "ADMIN"] },
  { href: "/dashboard/customer/cart", label: "Cart", roles: ["CUSTOMER", "ADMIN"] },
  { href: "/dashboard/customer/product-orders", label: "Product Orders", roles: ["CUSTOMER", "ADMIN"] },
  { href: "/dashboard/customer/appointments", label: "Appointments", roles: ["CUSTOMER", "ADMIN"] },
  { href: "/dashboard/freelancer/proposals", label: "Proposals", roles: ["FREELANCER", "ADMIN"] },
  { href: "/dashboard/seller/products", label: "My Products", roles: ["FREELANCER", "ADMIN"] },
  { href: "/dashboard/seller/orders", label: "Seller Orders", roles: ["FREELANCER", "ADMIN"] },
  { href: "/dashboard/provider/appointment-services", label: "Appointment Services", roles: ["FREELANCER", "ADMIN"] },
  { href: "/dashboard/provider/availability", label: "Availability", roles: ["FREELANCER", "ADMIN"] },
  { href: "/dashboard/provider/appointments", label: "Provider Appts", roles: ["FREELANCER", "ADMIN"] },
  { href: "/dashboard/business/profile", label: "My Business", roles: ["FREELANCER", "ADMIN"] },
  { href: "/dashboard/business/team", label: "Business Team", roles: ["FREELANCER", "ADMIN"] },
  { href: "/dashboard/customer/disputes", label: "Disputes", roles: ["CUSTOMER", "FREELANCER", "ADMIN"] },
  { href: "/dashboard/freelancer", label: "Freelancer", roles: ["FREELANCER", "ADMIN"] },
  { href: "/dashboard/freelancer/earnings", label: "Earnings", roles: ["FREELANCER", "ADMIN"] },
  { href: "/dashboard/seller/earnings", label: "Seller Earnings", roles: ["FREELANCER", "ADMIN"] },
  { href: "/dashboard/provider/earnings", label: "Provider Earnings", roles: ["FREELANCER", "ADMIN"] },
  { href: "/dashboard/provider/verification", label: "Verification", roles: ["FREELANCER", "ADMIN"] },
  { href: "/dashboard/messages", label: "Messages", roles: ["CUSTOMER", "FREELANCER", "ADMIN"] },
  { href: "/dashboard/notifications", label: "Notifications", roles: ["CUSTOMER", "FREELANCER", "ADMIN"] },
  { href: "/dashboard/admin", label: "Admin", roles: ["ADMIN"] },
  { href: "/dashboard/admin/services", label: "Services", roles: ["ADMIN"] },
  { href: "/dashboard/admin/categories", label: "Categories", roles: ["ADMIN"] },
  { href: "/dashboard/admin/payments", label: "Finance", roles: ["ADMIN"] },
  { href: "/dashboard/admin/reconciliation", label: "Reconciliation", roles: ["ADMIN"] },
  { href: "/dashboard/admin/reviews", label: "Reviews", roles: ["ADMIN"] },
  { href: "/dashboard/admin/reports", label: "Reports", roles: ["ADMIN"] },
  { href: "/dashboard/admin/disputes", label: "Disputes", roles: ["ADMIN"] },
  { href: "/dashboard/admin/verifications", label: "Verifications", roles: ["ADMIN"] },
  { href: "/dashboard/admin/audit-logs", label: "Audit Logs", roles: ["ADMIN"] },
  { href: "/dashboard/admin/local-businesses", label: "Local Businesses", roles: ["ADMIN"] },
];

function roleLabel(role: string): string {
  return role.charAt(0) + role.slice(1).toLowerCase();
}

function initials(name: string | null | undefined, email: string | undefined): string {
  const source = (name ?? email ?? "U").trim();
  if (!source) return "U";
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase();
  return source.slice(0, 2).toUpperCase();
}

export function DashboardShell({ children }: { children: ReactNode }): React.JSX.Element {
  const pathname = usePathname();
  const router = useRouter();
  const { user, logout } = useAuth();
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    function onDocClick(e: MouseEvent): void {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    }
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  useEffect(() => {
    setMenuOpen(false);
    setMobileNavOpen(false);
  }, [pathname]);

  const handleLogout = async (): Promise<void> => {
    setLogoutError(null);
    setIsLoggingOut(true);
    try {
      await logout();
      router.push("/login");
      router.refresh();
    } catch {
      setLogoutError("Could not sign out. Please try again.");
    } finally {
      setIsLoggingOut(false);
    }
  };

  const visibleItems = NAV_ITEMS.filter((item) => (user ? item.roles.includes(user.role) : false));

  return (
    <div className="min-h-screen bg-[linear-gradient(180deg,#f8fafc_0%,#f1f5f9_100%)]">
      <header className="border-border/80 bg-card/90 sticky top-0 z-20 border-b backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <Link href="/" className="flex items-center gap-3" aria-label="Go to SkillBridge homepage">
              <span className="bg-navy text-primary-foreground flex h-9 w-9 items-center justify-center rounded-xl text-xs font-bold">SB</span>
              <span className="text-navy font-semibold tracking-tight">{APP.name}</span>
            </Link>
            <Link href="/" className="text-muted-foreground hover:text-navy hidden rounded-md px-2 py-2 text-sm font-medium transition-colors sm:inline-flex">
              Home
            </Link>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              className="text-muted-foreground hover:bg-muted hover:text-navy inline-flex rounded-md px-3 py-2 text-sm font-medium md:hidden"
              onClick={() => setMobileNavOpen((v) => !v)}
              aria-expanded={mobileNavOpen}
              aria-controls="mobile-dashboard-nav"
            >
              Menu
            </button>

            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => setMenuOpen((v) => !v)}
                className="hover:bg-muted flex items-center gap-2 rounded-lg border border-border/70 bg-background px-2 py-1.5 text-left transition-colors"
                aria-haspopup="menu"
                aria-expanded={menuOpen}
              >
                <span className="bg-electric-blue/10 text-navy flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold">
                  {initials(user?.name ?? null, user?.email)}
                </span>
                <span className="hidden sm:block">
                  <span className="text-navy block max-w-[160px] truncate text-sm font-medium">{user?.name ?? user?.email ?? "Account"}</span>
                  <span className="text-muted-foreground block text-[11px]">{user?.role ? roleLabel(user.role) : ""}</span>
                </span>
              </button>

              {menuOpen ? (
                <div role="menu" className="absolute right-0 z-30 mt-2 w-56 rounded-xl border bg-card p-1.5 shadow-lg">
                  <div className="border-b px-3 py-2 sm:hidden">
                    <p className="text-navy truncate text-sm font-medium">{user?.name ?? user?.email ?? "Account"}</p>
                    <p className="text-muted-foreground text-xs">{user?.role ? roleLabel(user.role) : ""}</p>
                  </div>
                  <Link role="menuitem" href="/dashboard/profile" className="text-foreground hover:bg-muted block rounded-md px-3 py-2 text-sm">Profile</Link>
                  <Link role="menuitem" href="/dashboard" className="text-foreground hover:bg-muted block rounded-md px-3 py-2 text-sm">Dashboard overview</Link>
                  <Link role="menuitem" href="/" className="text-foreground hover:bg-muted block rounded-md px-3 py-2 text-sm">Visit homepage</Link>
                  <div className="my-1 border-t" />
                  <button
                    role="menuitem"
                    type="button"
                    onClick={() => void handleLogout()}
                    disabled={isLoggingOut}
                    className="text-foreground hover:bg-muted block w-full rounded-md px-3 py-2 text-left text-sm disabled:opacity-60"
                  >
                    {isLoggingOut ? "Signing out..." : "Logout"}
                  </button>
                </div>
              ) : null}
            </div>

            <Button variant="outline" size="sm" onClick={() => void handleLogout()} disabled={isLoggingOut} className="hidden sm:inline-flex">
              {isLoggingOut ? "Signing out..." : "Logout"}
            </Button>
          </div>
        </div>

        <nav className="mx-auto hidden max-w-7xl items-center gap-1 overflow-x-auto px-4 pb-3 sm:px-6 md:flex" aria-label="Dashboard navigation">
          {visibleItems.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "whitespace-nowrap rounded-md px-3 py-2 text-sm font-medium transition-colors",
                  active ? "bg-muted text-navy" : "text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        {mobileNavOpen ? (
          <nav id="mobile-dashboard-nav" className="border-t px-4 py-3 md:hidden" aria-label="Mobile dashboard navigation">
            <div className="grid gap-1">
              <Link href="/" className="text-muted-foreground hover:bg-muted hover:text-navy rounded-md px-3 py-2 text-sm font-medium">Home</Link>
              {visibleItems.map((item) => {
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={cn(
                      "rounded-md px-3 py-2 text-sm font-medium transition-colors",
                      active ? "bg-muted text-navy" : "text-muted-foreground hover:bg-muted hover:text-foreground",
                    )}
                  >
                    {item.label}
                  </Link>
                );
              })}
              <button
                type="button"
                onClick={() => void handleLogout()}
                disabled={isLoggingOut}
                className="text-muted-foreground hover:bg-muted hover:text-navy rounded-md px-3 py-2 text-left text-sm font-medium disabled:opacity-60"
              >
                {isLoggingOut ? "Signing out..." : "Logout"}
              </button>
            </div>
          </nav>
        ) : null}
      </header>

      {logoutError ? (
        <div className="mx-auto max-w-7xl px-4 pt-4 sm:px-6">
          <div className="rounded-lg border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm text-destructive" role="alert">
            {logoutError}
          </div>
        </div>
      ) : null}

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8">{children}</main>
    </div>
  );
}
