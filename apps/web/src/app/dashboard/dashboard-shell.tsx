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
type IconName =
  | "home" | "compass" | "calendar" | "calendarCheck" | "briefcase" | "box" | "cart" | "file" | "fileCheck"
  | "wallet" | "star" | "shield" | "flag" | "message" | "bell" | "user" | "layers" | "clock" | "chart" | "badge" | "sliders" | "scale" | "heart";
type NavItem = {
  href: string;
  label: string;
  roles: readonly UserRole[];
  group: string;
  icon: IconName;
  capability?: Capability;
  onboarding?: boolean;
};

const ALL: readonly UserRole[] = ["CUSTOMER", "FREELANCER", "ADMIN"];
const CA: readonly UserRole[] = ["CUSTOMER", "ADMIN"];
const FA: readonly UserRole[] = ["FREELANCER", "ADMIN"];

const NAV_ITEMS: ReadonlyArray<NavItem> = [
  { href: "/dashboard", label: "Overview", roles: ALL, group: "overview", icon: "home" },
  // Discover (public marketplace, all roles)
  { href: "/services", label: "Services", roles: ALL, group: "discover", icon: "compass" },
  { href: "/products", label: "Products", roles: ALL, group: "discover", icon: "box" },
  { href: "/projects", label: "Projects", roles: ALL, group: "discover", icon: "briefcase" },
  { href: "/appointments", label: "Appointments", roles: ALL, group: "discover", icon: "calendar" },
  { href: "/local", label: "Local Businesses", roles: ALL, group: "discover", icon: "layers" },
  // Customer activity
  { href: "/dashboard/customer/bookings", label: "My Bookings", roles: CA, group: "activity", icon: "calendarCheck" },
  { href: "/dashboard/customer/orders", label: "Orders", roles: CA, group: "activity", icon: "file" },
  { href: "/dashboard/customer/product-orders", label: "Product Orders", roles: CA, group: "activity", icon: "box" },
  { href: "/dashboard/customer/appointments", label: "Appointments", roles: CA, group: "activity", icon: "calendar" },
  { href: "/dashboard/client/projects", label: "My Projects", roles: CA, group: "activity", icon: "briefcase" },
  { href: "/dashboard/customer/contracts", label: "Contracts", roles: CA, group: "activity", icon: "fileCheck" },
  { href: "/dashboard/customer/cart", label: "Cart", roles: CA, group: "activity", icon: "cart" },
{ href: "/dashboard/favorites", label: "Saved Items", roles: ALL, group: "activity", icon: "heart" },
  { href: "/dashboard/customer/payments", label: "Payments & Refunds", roles: CA, group: "finance", icon: "wallet" },
  { href: "/dashboard/customer/reviews", label: "Reviews", roles: CA, group: "support", icon: "star" },
  { href: "/dashboard/customer/reports", label: "Reports", roles: CA, group: "support", icon: "flag" },
  { href: "/dashboard/customer/disputes", label: "Disputes", roles: CA, group: "support", icon: "shield" },
  // Freelancer work
  { href: "/dashboard/freelancer/services", label: "My Services", roles: FA, group: "work", icon: "layers" },
  { href: "/dashboard/freelancer/bookings", label: "Bookings", roles: FA, group: "work", icon: "calendarCheck" },
  { href: "/dashboard/freelancer/orders", label: "Orders", roles: FA, group: "work", icon: "file" },
  { href: "/dashboard/freelancer/availability", label: "Availability", roles: FA, group: "work", icon: "clock" },
  { href: "/dashboard/freelancer/proposals", label: "Proposals", roles: FA, group: "projects", icon: "file" },
  { href: "/dashboard/freelancer/contracts", label: "Contracts", roles: FA, group: "projects", icon: "fileCheck" },
  // Seller capability
  { href: "/dashboard/seller", label: "Become a Seller", roles: ["FREELANCER"], group: "sell", icon: "box", capability: "seller", onboarding: true },
  { href: "/dashboard/seller/products", label: "My Products", roles: FA, group: "sell", icon: "box", capability: "seller" },
  { href: "/dashboard/seller/orders", label: "Seller Orders", roles: FA, group: "sell", icon: "file", capability: "seller" },
  { href: "/dashboard/seller/earnings", label: "Seller Earnings", roles: FA, group: "finance", icon: "chart", capability: "seller" },
  // Provider capability
  { href: "/dashboard/provider/appointment-services", label: "Provider Setup", roles: ["FREELANCER"], group: "provider", icon: "sliders", capability: "provider", onboarding: true },
  { href: "/dashboard/provider/appointment-services", label: "Appointment Services", roles: FA, group: "provider", icon: "calendar", capability: "provider" },
  { href: "/dashboard/provider/availability", label: "Provider Availability", roles: FA, group: "provider", icon: "clock", capability: "provider" },
  { href: "/dashboard/provider/appointments", label: "Provider Appointments", roles: FA, group: "provider", icon: "calendarCheck", capability: "provider" },
  { href: "/dashboard/provider/earnings", label: "Provider Earnings", roles: FA, group: "finance", icon: "chart", capability: "provider" },
  { href: "/dashboard/provider/verification", label: "Verification", roles: FA, group: "provider", icon: "badge", capability: "provider" },
  // Business
  { href: "/dashboard/business/profile", label: "My Business", roles: FA, group: "business", icon: "briefcase" },
  { href: "/dashboard/business/team", label: "Business Team", roles: FA, group: "business", icon: "user" },
  { href: "/dashboard/business/inquiries", label: "Business Inquiries", roles: FA, group: "business", icon: "message" },
  // Freelancer finance + workspace home
  { href: "/dashboard/freelancer", label: "Freelancer Home", roles: FA, group: "work", icon: "briefcase" },
  { href: "/dashboard/freelancer/earnings", label: "Earnings", roles: FA, group: "finance", icon: "wallet" },
  // Communication (all)
  { href: "/dashboard/messages", label: "Messages", roles: ALL, group: "communication", icon: "message" },
  { href: "/dashboard/ai-chat", label: "AI Chat", roles: ALL, group: "communication", icon: "message" },
  { href: "/dashboard/notifications", label: "Notifications", roles: ALL, group: "communication", icon: "bell" },
  // Account (all)
  { href: "/dashboard/profile", label: "Profile & Settings", roles: ALL, group: "account", icon: "user" },
  // Admin operations
  { href: "/dashboard/admin", label: "Admin Overview", roles: ["ADMIN"], group: "operations", icon: "chart" },
  { href: "/dashboard/admin/services", label: "Service Moderation", roles: ["ADMIN"], group: "operations", icon: "layers" },
  { href: "/dashboard/admin/categories", label: "Categories", roles: ["ADMIN"], group: "operations", icon: "box" },
  { href: "/dashboard/admin/disputes", label: "Disputes", roles: ["ADMIN"], group: "operations", icon: "shield" },
  { href: "/dashboard/admin/reviews", label: "Review Moderation", roles: ["ADMIN"], group: "operations", icon: "star" },
  { href: "/dashboard/admin/reports", label: "Reports", roles: ["ADMIN"], group: "operations", icon: "flag" },
  { href: "/dashboard/admin/verifications", label: "Verifications", roles: ["ADMIN"], group: "operations", icon: "badge" },
  { href: "/dashboard/admin/local-businesses", label: "Local Businesses", roles: ["ADMIN"], group: "operations", icon: "briefcase" },
  // Admin finance
  { href: "/dashboard/admin/payments", label: "Payments & Finance", roles: ["ADMIN"], group: "finance", icon: "wallet" },
  { href: "/dashboard/admin/reconciliation", label: "Reconciliation", roles: ["ADMIN"], group: "finance", icon: "scale" },
  // Administration
  { href: "/dashboard/admin/users", label: "Users", roles: ["ADMIN"], group: "administration", icon: "user" },
  { href: "/dashboard/admin/audit-logs", label: "Audit Logs", roles: ["ADMIN"], group: "administration", icon: "file" },
];

const GROUP_LABELS: Record<string, string> = {
  overview: "Overview",
  operations: "Operations",
  finance: "Finance",
  administration: "Administration",
  discover: "Discover",
  activity: "My Activity",
  work: "Work",
  sell: "Sell",
  provider: "Appointments",
  projects: "Projects & Contracts",
  business: "Business",
  communication: "Communication",
  support: "Support & Safety",
  account: "Account",
};

const GROUP_ORDER = ["overview", "operations", "finance", "administration", "discover", "activity", "work", "sell", "provider", "projects", "business", "communication", "support", "account"];

const ICON_PATHS: Record<IconName, ReactNode> = {
  home: (<><path d="M3 10.5 12 3l9 7.5" /><path d="M5 9.5V21h14V9.5" /><path d="M9.5 21v-6h5v6" /></>),
  compass: (<><circle cx="12" cy="12" r="9" /><path d="m15.5 8.5-2 5-5 2 2-5z" /></>),
  calendar: (<><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></>),
  calendarCheck: (<><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4M9 16l2 2 4-4" /></>),
  briefcase: (<><rect x="3" y="7" width="18" height="13" rx="2" /><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M3 13h18" /></>),
  box: (<><path d="M21 8 12 3 3 8v8l9 5 9-5z" /><path d="M3 8l9 5 9-5M12 13v8" /></>),
  cart: (<><circle cx="9" cy="20" r="1.6" /><circle cx="17" cy="20" r="1.6" /><path d="M2 3h3l2.6 12.5a1 1 0 0 0 1 .5h8.9a1 1 0 0 0 1-.8L20.5 7H6" /></>),
  file: (<><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5M9 13h6M9 17h6" /></>),
  fileCheck: (<><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5M9 15l2 2 4-4" /></>),
  wallet: (<><path d="M3 7a2 2 0 0 1 2-2h13v3" /><path d="M5 5v14a2 2 0 0 0 2 2h13a1 1 0 0 0 1-1V8a1 1 0 0 0-1-1H5z" /><circle cx="16.5" cy="13.5" r="1.3" fill="currentColor" stroke="none" /></>),
  star: (<path d="m12 3 2.7 5.6 6.1.8-4.5 4.2 1.1 6-5.4-2.9-5.4 2.9 1.1-6L3.2 9.4l6.1-.8z" />),
  shield: (<><path d="M12 3l7 3v5c0 5-3.2 8.4-7 10-3.8-1.6-7-5-7-10V6z" /><path d="m9 12 2 2 4-4" /></>),
  flag: (<><path d="M5 21V4" /><path d="M5 4h13l-2.5 4L18 12H5" /></>),
  message: (<><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /></>),
  bell: (<><path d="M18 8a6 6 0 1 0-12 0c0 7-3 8-3 8h18s-3-1-3-8" /><path d="M10.3 21a2 2 0 0 0 3.4 0" /></>),
  user: (<><circle cx="12" cy="8" r="4" /><path d="M4 21c1.5-4 5-6 8-6s6.5 2 8 6" /></>),
  layers: (<><path d="m12 3 9 5-9 5-9-5z" /><path d="m3 13 9 5 9-5" /></>),
  clock: (<><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3.5 2" /></>),
  chart: (<><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></>),
  badge: (<><circle cx="12" cy="10" r="6" /><path d="m9.5 10 2 2 3.5-3.5M8.5 15 7 21l5-2.6L17 21l-1.5-6" /></>),
  sliders: (<><path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0" /><circle cx="16" cy="6" r="2" /><circle cx="10" cy="12" r="2" /><circle cx="18" cy="18" r="2" /></>),
  scale: (<><path d="M12 3v18M5 7l7-4 7 4M3 7l2 6a3.5 3.5 0 0 1-4 0zM19 7l2 6a3.5 3.5 0 0 1-4 0zM8 21h8" /></>),
  heart: (<path d="M12 20.7C6.4 16.9 3 13.6 3 9.9 3 7.2 5 5 7.6 5c1.7 0 3.4 1 4.4 2.4C13 6 14.7 5 16.4 5 19 5 21 7.2 21 9.9c0 3.7-3.4 7-9 10.8z" />),
};

function NavIcon({ name }: { name: IconName }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-[18px] w-[18px] shrink-0" aria-hidden="true">
      {ICON_PATHS[name]}
    </svg>
  );
}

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

function NavList({ items, pathname, onNavigate }: { items: NavItem[]; pathname: string | null; onNavigate?: () => void }) {
  const groups = GROUP_ORDER.map((g) => ({ id: g, label: GROUP_LABELS[g] ?? g, items: items.filter((i) => i.group === g) })).filter((g) => g.items.length > 0);
  return (
    <div className="space-y-5">
      {groups.map((group) => (
        <div key={group.id}>
          <p className="px-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">{group.label}</p>
          <ul className="mt-1.5 space-y-0.5">
            {group.items.map((item) => {
              const active = pathname === item.href;
              return (
                <li key={`${item.href}-${item.label}`}>
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                      active ? "bg-navy text-white shadow-sm" : "text-slate-600 hover:bg-muted hover:text-navy",
                    )}
                  >
                    <NavIcon name={item.icon} />
                    <span className="truncate">{item.label}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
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
    function onKey(e: KeyboardEvent): void {
      if (e.key === "Escape") { setMobileNavOpen(false); setMenuOpen(false); }
    }
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDocClick); document.removeEventListener("keydown", onKey); };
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

  const activeItem = visibleItems.find((i) => i.href === pathname) ?? [...visibleItems].sort((a, b) => b.href.length - a.href.length).find((i) => pathname?.startsWith(i.href + "/"));
  const crumbTop = activeItem ? (GROUP_LABELS[activeItem.group] ?? "") : "";

  const userMenu = (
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
        <div role="menu" className="absolute right-0 z-40 mt-2 w-60 rounded-2xl border border-border bg-white p-1.5 shadow-pop">
          <div className="border-b border-border px-3 py-2.5">
            <p className="truncate text-sm font-medium text-navy">{user?.name ?? user?.email ?? "Account"}</p>
            <p className="truncate text-xs text-muted-foreground">{user?.email ?? ""}</p>
          </div>
          <Link role="menuitem" href="/dashboard/profile" className="block rounded-lg px-3 py-2 text-sm text-foreground hover:bg-muted">Profile & settings</Link>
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
  );

  const brand = (
    <Link href="/dashboard" className="flex items-center gap-2.5">
      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-navy text-sm font-bold text-white shadow-sm">SB</span>
      <span className="text-navy text-lg font-bold tracking-tight">{APP.name}</span>
    </Link>
  );

  const sidebarFooter = (
    <div className="border-t border-border p-3">
      <div className="flex items-center gap-2.5 rounded-xl bg-muted/60 px-3 py-2.5">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blue-50 text-xs font-bold text-navy">
          {initials(user?.name ?? null, user?.email)}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium text-navy">{user?.name ?? user?.email ?? "Account"}</span>
          <span className="block text-[11px] text-muted-foreground">{user?.role ? `${roleLabel(user.role)} workspace` : ""}</span>
        </span>
      </div>
      <div className="mt-2 flex gap-2">
        <Link href="/dashboard/profile" className="flex-1 rounded-lg border border-border px-3 py-2 text-center text-sm font-medium text-navy hover:bg-muted">Profile</Link>
        <button
          type="button"
          onClick={() => void handleLogout()}
          disabled={isLoggingOut}
          className="flex-1 rounded-lg bg-navy px-3 py-2 text-sm font-medium text-white hover:bg-navy/90 disabled:opacity-60"
        >
          {isLoggingOut ? "Signing out..." : "Logout"}
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-background">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[272px] flex-col border-r border-border bg-white lg:flex" aria-label="Dashboard sidebar">
        <div className="flex h-16 items-center border-b border-border px-5">{brand}</div>
        <nav className="flex-1 overflow-y-auto px-3 py-4" aria-label="Dashboard navigation">
          <NavList items={visibleItems} pathname={pathname} />
        </nav>
        {sidebarFooter}
      </aside>

      <div className="lg:pl-[272px]">
        <header className="sticky top-0 z-20 border-b border-border/70 bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/85">
          <div className="mx-auto flex h-16 max-w-[1280px] items-center justify-between gap-3 px-4 sm:px-6">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-medium text-navy hover:bg-muted lg:hidden"
                onClick={() => setMobileNavOpen(true)}
                aria-expanded={mobileNavOpen}
                aria-controls="mobile-dashboard-nav"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" className="h-5 w-5" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
                <span className="hidden sm:inline">Menu</span>
              </button>
              <div className="flex items-center gap-2 lg:hidden">{brand}</div>
              <nav aria-label="Breadcrumb" className="hidden min-w-0 items-center gap-1.5 text-sm lg:flex">
                <Link href="/dashboard" className="shrink-0 font-medium text-muted-foreground hover:text-navy">Dashboard</Link>
                {crumbTop && activeItem && activeItem.href !== "/dashboard" ? (
                  <>
                    <span aria-hidden="true" className="text-muted-foreground/60">/</span>
                    <span className="truncate text-muted-foreground">{crumbTop}</span>
                    <span aria-hidden="true" className="text-muted-foreground/60">/</span>
                    <span className="truncate font-medium text-navy">{activeItem.label}</span>
                  </>
                ) : null}
              </nav>
            </div>
            <div className="flex shrink-0 items-center gap-2 sm:gap-3">
              <Link href="/" className="hidden rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-navy md:inline-flex">Visit site</Link>
              {userMenu}
            </div>
          </div>
        </header>

        {logoutError ? (
          <div className="mx-auto max-w-[1280px] px-4 pt-4 sm:px-6">
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800" role="alert">
              {logoutError}
            </div>
          </div>
        ) : null}

        <main className="mx-auto w-full max-w-[1280px] px-4 py-6 sm:px-6 sm:py-8">{children}</main>
      </div>

      {/* Mobile drawer */}
      {mobileNavOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Dashboard navigation">
          <button type="button" aria-label="Close navigation" className="absolute inset-0 bg-navy/45" onClick={() => setMobileNavOpen(false)} />
          <div id="mobile-dashboard-nav" className="absolute inset-y-0 left-0 flex w-[290px] max-w-[85vw] flex-col bg-white shadow-pop">
            <div className="flex h-16 items-center justify-between border-b border-border px-4">
              {brand}
              <button type="button" onClick={() => setMobileNavOpen(false)} aria-label="Close navigation" className="rounded-lg border border-border px-2.5 py-1.5 text-sm font-medium text-navy hover:bg-muted">Close</button>
            </div>
            <nav className="flex-1 overflow-y-auto px-3 py-4" aria-label="Mobile dashboard navigation">
              <NavList items={visibleItems} pathname={pathname} onNavigate={() => setMobileNavOpen(false)} />
            </nav>
            {sidebarFooter}
          </div>
        </div>
      ) : null}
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
