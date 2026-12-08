"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import { APP } from "@skillbridge/constants";
import { useAuth } from "@/components/auth/auth-provider";
import { cn } from "@/lib/utils";
import type { UserRole } from "@/lib/auth/types";
import { DashboardCapabilitiesProvider, useDashboardCapabilities } from "./capabilities";

type Capability = "seller" | "provider";
type NavItem = { href: string; label: string; roles: readonly UserRole[]; capability?: Capability; onboarding?: boolean };

const NAV_ITEMS: ReadonlyArray<NavItem> = [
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
  { href: "/dashboard/seller", label: "Become a Seller", roles: ["FREELANCER"], capability: "seller", onboarding: true },
  { href: "/dashboard/seller/products", label: "My Products", roles: ["FREELANCER", "ADMIN"], capability: "seller" },
  { href: "/dashboard/seller/orders", label: "Seller Orders", roles: ["FREELANCER", "ADMIN"], capability: "seller" },
  { href: "/dashboard/seller/earnings", label: "Seller Earnings", roles: ["FREELANCER", "ADMIN"], capability: "seller" },
  { href: "/dashboard/provider/appointment-services", label: "Provider setup", roles: ["FREELANCER"], capability: "provider", onboarding: true },
  { href: "/dashboard/provider/appointment-services", label: "Appointment Services", roles: ["FREELANCER", "ADMIN"], capability: "provider" },
  { href: "/dashboard/provider/availability", label: "Availability", roles: ["FREELANCER", "ADMIN"], capability: "provider" },
  { href: "/dashboard/provider/appointments", label: "Provider Appts", roles: ["FREELANCER", "ADMIN"], capability: "provider" },
  { href: "/dashboard/provider/earnings", label: "Provider Earnings", roles: ["FREELANCER", "ADMIN"], capability: "provider" },
  { href: "/dashboard/business/profile", label: "My Business", roles: ["FREELANCER", "ADMIN"] },
  { href: "/dashboard/business/team", label: "Business Team", roles: ["FREELANCER", "ADMIN"] },
  { href: "/dashboard/customer/disputes", label: "Disputes", roles: ["CUSTOMER", "FREELANCER", "ADMIN"] },
  { href: "/dashboard/freelancer", label: "Freelancer", roles: ["FREELANCER", "ADMIN"] },
  { href: "/dashboard/freelancer/earnings", label: "Earnings", roles: ["FREELANCER", "ADMIN"] },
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

function DashboardShellInner({ children }: { children: ReactNode }): React.JSX.Element {
  const pathname = usePathname();
  const router = useRouter();
  const { user, logout } = useAuth();
  const { seller, provider } = useDashboardCapabilities();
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

  const visibleItems = NAV_ITEMS.filter((item) => {
    if (!user || !item.roles.includes(user.role)) return false;
    if (!item.capability) return true;
    if (user.role === "ADMIN") return !item.onboarding; // admin keeps management links
    // FREELANCER: show management only when profile is known-present.
    // Show onboarding when profile is missing or unknown (safe: backend enforces policy).
    const cap = item.capability === "seller" ? seller : provider;
    if (item.onboarding) return cap.status !== "present";
    return cap.status === "present";
  });

  return (
    <div className="min-h-screen bg-[#f6f8fb]">
      <header className="sticky top-0 z-30 border-b border-border/70 bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/85">
        <div className="mx-auto flex h-16 max-w-[1400px] items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-4">
            <Link href="/" className="flex items-center gap-2.5" aria-label="Go to SkillBridge homepage">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-navy text-sm font-bold text-white shadow-sm">SB</span>
              <span className="text-navy text-lg font-bold tracking-tight">{APP.name}</span>
            </Link>
            <span className="hidden h-6 w-px bg-border sm:block" />
            <div className="hidden sm:block">
              <p className="text-sm font-medium text-navy">Dashboard</p>
              <p className="text-xs text-muted-foreground">{user?.role ? roleLabel(user.role) : "Account"} workspace</p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <Link href="/" className="hidden rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-navy md:inline-flex">Visit site</Link>
            <button
              type="button"
              className="inline-flex rounded-lg border border-border px-3 py-2 text-sm font-medium text-navy hover:bg-muted md:hidden"
              onClick={() => setMobileNavOpen((v) => !v)}
              aria-expanded={mobileNavOpen}
              aria-controls="mobile-dashboard-nav"
            >
              {mobileNavOpen ? "Close" : "Menu"}
            </button>

            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => setMenuOpen((v) => !v)}
                className="flex items-center gap-2 rounded-xl border border-border bg-white px-2 py-1.5 text-left transition-colors hover:bg-muted/50"
                aria-haspopup="menu"
                aria-expanded={menuOpen}
              >
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-blue-50 text-xs font-bold text-navy">
                  {initials(user?.name ?? null, user?.email)}
                </span>
                <span className="hidden sm:block">
                  <span className="block max-w-[170px] truncate text-sm font-medium text-navy">{user?.name ?? user?.email ?? "Account"}</span>
                  <span className="block text-[11px] text-muted-foreground">{user?.role ? roleLabel(user.role) : ""}</span>
                </span>
              </button>

              {menuOpen ? (
                <div role="menu" className="absolute right-0 z-30 mt-2 w-60 rounded-2xl border border-border bg-white p-1.5 shadow-lg">
                  <div className="border-b border-border px-3 py-2.5">
                    <p className="truncate text-sm font-medium text-navy">{user?.name ?? user?.email ?? "Account"}</p>
                    <p className="truncate text-xs text-muted-foreground">{user?.email ?? ""}</p>
                  </div>
                  <Link role="menuitem" href="/dashboard/profile" className="block rounded-lg px-3 py-2 text-sm text-foreground hover:bg-muted">Profile</Link>
                  <Link role="menuitem" href="/dashboard" className="block rounded-lg px-3 py-2 text-sm text-foreground hover:bg-muted">Dashboard overview</Link>
                  <Link role="menuitem" href="/" className="block rounded-lg px-3 py-2 text-sm text-foreground hover:bg-muted">Visit homepage</Link>
                  <div className="my-1 border-t border-border" />
                  <button
                    role="menuitem"
                    type="button"
                    onClick={() => void handleLogout()}
                    disabled={isLoggingOut}
                    className="block w-full rounded-lg px-3 py-2 text-left text-sm text-foreground hover:bg-muted disabled:opacity-60"
                  >
                    {isLoggingOut ? "Signing out..." : "Logout"}
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        </div>

        <nav className="mx-auto hidden max-w-[1400px] items-center gap-1 overflow-x-auto px-4 pb-3 sm:px-6 md:flex" aria-label="Dashboard navigation">
          {visibleItems.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={`${item.href}-${item.label}`}
                href={item.href}
                className={cn(
                  "whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                  active ? "bg-navy text-white shadow-sm" : "text-muted-foreground hover:bg-muted hover:text-navy",
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        {mobileNavOpen ? (
          <nav id="mobile-dashboard-nav" className="border-t border-border bg-white px-4 py-3 md:hidden" aria-label="Mobile dashboard navigation">
            <div className="grid gap-1">
              <Link href="/" className="rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-navy">Visit site</Link>
              {visibleItems.map((item) => {
                const active = pathname === item.href;
                return (
                  <Link
                    key={`${item.href}-${item.label}`}
                    href={item.href}
                    className={cn(
                      "rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                      active ? "bg-navy text-white" : "text-muted-foreground hover:bg-muted hover:text-navy",
                    )}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </div>
          </nav>
        ) : null}
      </header>

      {logoutError ? (
        <div className="mx-auto max-w-[1400px] px-4 pt-4 sm:px-6">
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800" role="alert">
            {logoutError}
          </div>
        </div>
      ) : null}

      <main className="mx-auto max-w-[1400px] px-4 py-6 sm:px-6 sm:py-8">{children}</main>
    </div>
  );
}

export function DashboardShell({ children }: { children: ReactNode }): React.JSX.Element {
  return (
    <DashboardCapabilitiesProvider>
      <DashboardShellInner>{children}</DashboardShellInner>
    </DashboardCapabilitiesProvider>
  );
}
