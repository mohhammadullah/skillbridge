"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth/auth-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DashboardPageHeader } from "@/components/ui/dashboard-page-header";
import { DashboardStatCard } from "@/components/ui/dashboard-stat-card";
import { useDashboardCapabilities } from "./capabilities";
import type { UserRole } from "@/lib/auth/types";
import { Icon, type IconName } from "@/components/ui/icon";

const GROUP_ICONS: Record<string, IconName> = {
  Communication: "message",
  "My Activity": "clock",
  Work: "briefcase",
  "Projects & Contracts": "fileCheck",
  Finance: "wallet",
  Sell: "box",
  Appointments: "calendar",
  Operations: "chart",
};

type Capability = "seller" | "provider";
type QuickLink = { href: string; label: string; desc: string; roles: readonly UserRole[]; capability?: Capability; group: string };
type NotificationItem = { id: string; title?: string; type?: string; createdAt?: string; readAt?: string | null };

const quickLinks: ReadonlyArray<QuickLink> = [
  { href: "/dashboard/messages", label: "Messages", desc: "Conversations and updates", roles: ["CUSTOMER", "FREELANCER", "ADMIN"], group: "Communication" },
  { href: "/dashboard/notifications", label: "Notifications", desc: "Alerts and activity", roles: ["CUSTOMER", "FREELANCER", "ADMIN"], group: "Communication" },
  { href: "/dashboard/customer/bookings", label: "Bookings", desc: "Service bookings and status", roles: ["CUSTOMER", "ADMIN"], group: "My Activity" },
  { href: "/dashboard/customer/orders", label: "Orders", desc: "Order and payment tracking", roles: ["CUSTOMER", "ADMIN"], group: "My Activity" },
  { href: "/dashboard/customer/product-orders", label: "Product orders", desc: "Marketplace purchases", roles: ["CUSTOMER", "ADMIN"], group: "My Activity" },
  { href: "/dashboard/customer/appointments", label: "Appointments", desc: "Scheduled sessions", roles: ["CUSTOMER", "ADMIN"], group: "My Activity" },
  { href: "/dashboard/freelancer/services", label: "My services", desc: "Manage your service listings", roles: ["FREELANCER", "ADMIN"], group: "Work" },
  { href: "/dashboard/freelancer/bookings", label: "Booking requests", desc: "Manage incoming bookings", roles: ["FREELANCER", "ADMIN"], group: "Work" },
  { href: "/dashboard/freelancer/proposals", label: "Proposals", desc: "Track project proposals", roles: ["FREELANCER", "ADMIN"], group: "Projects & Contracts" },
  { href: "/dashboard/freelancer/earnings", label: "Earnings", desc: "Earnings, hold and payout balance", roles: ["FREELANCER", "ADMIN"], group: "Finance" },
  { href: "/dashboard/seller/products", label: "Products", desc: "Manage product listings", roles: ["FREELANCER", "ADMIN"], capability: "seller", group: "Sell" },
  { href: "/dashboard/provider/appointments", label: "Provider appointments", desc: "Manage appointment requests", roles: ["FREELANCER", "ADMIN"], capability: "provider", group: "Appointments" },
  { href: "/dashboard/admin", label: "Admin overview", desc: "Moderation and platform operations", roles: ["ADMIN"], group: "Operations" },
];

function roleLabel(role: string): string {
  return role.charAt(0) + role.slice(1).toLowerCase();
}

function money(cents: number | undefined | null): string {
  if (typeof cents !== "number" || !Number.isFinite(cents)) return "—";
  return new Intl.NumberFormat("en-BD", { style: "currency", currency: "BDT", minimumFractionDigits: 2 }).format(cents / 100);
}

async function getJson<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) return null;
    return (await res.json().catch(() => null)) as T | null;
  } catch {
    return null;
  }
}

function asArray<T>(data: unknown): T[] {
  if (Array.isArray(data)) return data as T[];
  const items = (data as { items?: unknown } | null)?.items;
  return Array.isArray(items) ? (items as T[]) : [];
}

type Counts = { bookingsActive: number | null; bookingsCompleted: number | null; productOrders: number | null; appointments: number | null; projects: number | null; proposals: number | null; availableCents: number | null; netCents: number | null; feeCents: number | null; unread: number | null };
type AdminOverview = { users: { total: number }; verifications: { pending: number }; reports: { open: number }; disputes: { active: number }; testPayments?: Array<{ status: string; count: number; amountCents: number }> };

export default function DashboardPage(): React.JSX.Element {
  const { user } = useAuth();
  const { seller, provider } = useDashboardCapabilities();
  const role = user?.role;
  const [counts, setCounts] = useState<Counts>({ bookingsActive: null, bookingsCompleted: null, productOrders: null, appointments: null, projects: null, proposals: null, availableCents: null, netCents: null, feeCents: null, unread: null });
  const [recent, setRecent] = useState<NotificationItem[]>([]);
  const [admin, setAdmin] = useState<AdminOverview | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const unreadRaw = await getJson<{ count?: number; unreadCount?: number } | number>("/api/notifications/unread-count");
      const notifList = await getJson<{ items?: NotificationItem[] } | NotificationItem[]>("/api/notifications?limit=3");
      // DSC-04: only fetch the endpoints the signed-in role actually renders
      // (previously every role fired every endpoint, producing guaranteed-403 noise).
      const bookings = role === "CUSTOMER" || role === "FREELANCER" ? await getJson<unknown>("/api/booking/bookings/me") : null;
      const bookingItems = asArray<{ status?: string }>(bookings);
      const [productOrders, appointments, proposals, balance, earnings, adminData] = await Promise.all([
        role === "CUSTOMER" ? getJson<unknown>("/api/product-orders/me") : Promise.resolve(null),
        role === "CUSTOMER" ? getJson<unknown>("/api/appointments/me") : Promise.resolve(null),
        role === "FREELANCER" ? getJson<unknown>("/api/proposals/me") : Promise.resolve(null),
        role === "FREELANCER" ? getJson<{ availableCents?: number }>("/api/payouts/balance?recipientType=FREELANCER&currency=BDT") : Promise.resolve(null),
        role === "FREELANCER" ? getJson<{ totals?: { netAmountCents?: number; platformFeeCents?: number } }>("/api/payments/earnings/me") : Promise.resolve(null),
        role === "ADMIN" ? getJson<AdminOverview>("/api/admin/overview") : Promise.resolve(null),
      ]);
      if (cancelled) return;
      setRecent(asArray<NotificationItem>(notifList).slice(0, 3));
      setAdmin(adminData);
      setCounts({
        unread: typeof unreadRaw === "number" ? unreadRaw : (unreadRaw?.unreadCount ?? unreadRaw?.count ?? null),
        bookingsActive: bookingItems.length ? bookingItems.filter((b) => b.status === "REQUESTED" || b.status === "ACCEPTED").length : bookingItems.length === 0 ? 0 : null,
        bookingsCompleted: bookingItems.filter((b) => b.status === "COMPLETED").length,
        productOrders: productOrders ? asArray<unknown>(productOrders).length : null,
        appointments: appointments ? asArray<unknown>(appointments).length : null,
        proposals: proposals ? asArray<unknown>(proposals).length : null,
        projects: null,
        availableCents: typeof balance?.availableCents === "number" ? balance.availableCents : null,
        netCents: typeof earnings?.totals?.netAmountCents === "number" ? earnings.totals.netAmountCents : null,
        feeCents: typeof earnings?.totals?.platformFeeCents === "number" ? earnings.totals.platformFeeCents : null,
      });
    })();
    return () => { cancelled = true; };
  }, [role]);

  const links = quickLinks.filter((l) => {
    if (!role || !l.roles.includes(role)) return false;
    if (!l.capability) return true;
    if (role === "ADMIN") return true;
    const cap = l.capability === "seller" ? seller : provider;
    return cap.status === "present";
  });
  const groupedLinks = [...new Set(links.map((l) => l.group))].map((g) => ({ group: g, items: links.filter((l) => l.group === g) }));

  const attention: Array<{ text: string; href: string }> = [];
  if (counts.bookingsActive && counts.bookingsActive > 0) {
    attention.push(role === "FREELANCER"
      ? { text: `${counts.bookingsActive} booking request(s) need your response.`, href: "/dashboard/freelancer/bookings" }
      : { text: `${counts.bookingsActive} active booking(s) in progress.`, href: "/dashboard/customer/bookings" });
  }
  if (counts.unread && counts.unread > 0) attention.push({ text: `${counts.unread} unread notification(s).`, href: "/dashboard/notifications" });
  if (role === "ADMIN" && admin) {
    const pending = admin.verifications.pending + admin.reports.open + admin.disputes.active;
    if (pending > 0) attention.push({ text: `${pending} item(s) awaiting moderation attention.`, href: "/dashboard/admin" });
  }

  const kpis: Array<{ label: string; value: string; hint?: string; href?: string }> = role === "ADMIN" && admin ? [
    { label: "Users", value: String(admin.users.total), hint: "Across all roles", href: "/dashboard/admin" },
    { label: "Pending verifications", value: String(admin.verifications.pending), href: "/dashboard/admin/verifications" },
    { label: "Open reports", value: String(admin.reports.open), href: "/dashboard/admin/reports" },
    { label: "Active disputes", value: String(admin.disputes.active), href: "/dashboard/admin/disputes" },
    { label: "Test-mode payments", value: String((admin.testPayments ?? []).reduce((n, p) => n + p.count, 0)), hint: `${money((admin.testPayments ?? []).reduce((n, p) => n + p.amountCents, 0))} excluded from real totals`, href: "/dashboard/admin/payments" },
  ] : role === "FREELANCER" ? [
    { label: "Active bookings", value: counts.bookingsActive === null ? "—" : String(counts.bookingsActive), hint: "Requested + accepted", href: "/dashboard/freelancer/bookings" },
    { label: "Proposals", value: counts.proposals === null ? "—" : String(counts.proposals), href: "/dashboard/freelancer/proposals" },
    { label: "Net earned", value: money(counts.netCents), hint: counts.feeCents !== null ? `after ${money(counts.feeCents)} platform fee (2%)` : undefined, href: "/dashboard/freelancer/earnings" },
    { label: "Available balance", value: money(counts.availableCents), hint: "After 7-day hold & reservations", href: "/dashboard/freelancer/earnings" },
  ] : [
    { label: "Active bookings", value: counts.bookingsActive === null ? "—" : String(counts.bookingsActive), href: "/dashboard/customer/bookings" },
    { label: "Product orders", value: counts.productOrders === null ? "—" : String(counts.productOrders), href: "/dashboard/customer/product-orders" },
    { label: "Appointments", value: counts.appointments === null ? "—" : String(counts.appointments), href: "/dashboard/customer/appointments" },
    { label: "Unread notifications", value: counts.unread === null ? "—" : String(counts.unread), href: "/dashboard/notifications" },
  ];

  return (
    <div className="space-y-8">
      <DashboardPageHeader
        kicker="Workspace"
        title={user?.name ? `Welcome, ${user.name.split(" ")[0]}` : "Welcome to SkillBridge"}
        description="Your marketplace activity at a glance — everything below is loaded from your real account data."
        actions={(
          <>
            <Button asChild variant="outline"><Link href="/services">Browse services</Link></Button>
            <Button asChild><Link href="/dashboard/messages">Open messages</Link></Button>
          </>
        )}
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map((k) => (
          <Link key={k.label} href={k.href ?? "/dashboard"} className="block">
            <DashboardStatCard label={k.label} value={k.value} hint={k.hint} />
          </Link>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader>
            <CardTitle as="h2" className="text-lg">Needs attention</CardTitle>
            <CardDescription>Items that need your action, based on live account state.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {attention.length === 0 ? (
              <p className="text-sm text-muted-foreground">You&apos;re all caught up. New bookings, orders and messages will appear here.</p>
            ) : attention.map((a) => (
              <Link key={a.text} href={a.href} className="flex items-center justify-between gap-3 rounded-xl border border-accent/40 bg-accent-soft px-4 py-3 text-sm font-medium text-foreground transition-colors hover:bg-accent-soft/70">
                <span>{a.text}</span><span aria-hidden="true">→</span>
              </Link>
            ))}
            <div className="pt-1 text-sm text-muted-foreground">
              <p><span className="font-medium text-foreground">Account:</span> {user?.name ?? "Not set"} · {user ? roleLabel(user.role) : "-"}</p>
              <Link href="/dashboard/profile" className="font-medium text-primary hover:underline">View profile</Link>
            </div>
          </CardContent>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle as="h2" className="text-lg">Recent activity</CardTitle>
            <CardDescription>Latest notifications on your account.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {recent.length === 0 ? (
              <p className="text-sm text-muted-foreground">No recent notifications.</p>
            ) : recent.map((n) => (
              <div key={n.id} className="rounded-xl border border-border bg-muted/40 px-3.5 py-2.5">
                <p className="truncate text-sm font-medium text-navy">{n.title ?? n.type ?? "Notification"}</p>
                {n.createdAt ? <p className="mt-0.5 text-xs text-muted-foreground">{new Date(n.createdAt).toLocaleString()}</p> : null}
              </div>
            ))}
            <Link href="/dashboard/notifications" className="inline-flex pt-1 text-sm font-medium text-primary hover:underline">View all notifications</Link>
          </CardContent>
        </Card>
      </div>

      {groupedLinks.map((section) => (
        <div key={section.group}>
          <h2 className="text-base font-semibold text-navy">{section.group}</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {section.items.map((item) => (
              <Link key={`${item.href}-${item.label}`} href={item.href} className="card-lift group rounded-2xl border border-border bg-card p-4 shadow-card">
                <p className="flex items-center gap-2.5 font-semibold text-navy">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent-soft text-primary">
                    <Icon name={GROUP_ICONS[section.group] ?? "compass"} className="h-4 w-4" />
                  </span>
                  <span className="group-hover:text-primary">{item.label}</span>
                </p>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">{item.desc}</p>
              </Link>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
