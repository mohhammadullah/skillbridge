"use client";

import Link from "next/link";
import { useAuth } from "@/components/auth/auth-provider";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useDashboardCapabilities } from "./capabilities";
import type { UserRole } from "@/lib/auth/types";

type Capability = "seller" | "provider";
type QuickLink = { href: string; label: string; desc: string; roles: readonly UserRole[]; capability?: Capability };

function roleLabel(role: string): string {
  return role.charAt(0) + role.slice(1).toLowerCase();
}

const quickLinks: ReadonlyArray<QuickLink> = [
  { href: "/dashboard/messages", label: "Messages", desc: "Conversations and updates", roles: ["CUSTOMER", "FREELANCER", "ADMIN"] },
  { href: "/dashboard/notifications", label: "Notifications", desc: "Alerts and activity", roles: ["CUSTOMER", "FREELANCER", "ADMIN"] },
  { href: "/dashboard/customer/bookings", label: "Bookings", desc: "Service bookings and status", roles: ["CUSTOMER", "ADMIN"] },
  { href: "/dashboard/customer/orders", label: "Orders", desc: "Order and payment tracking", roles: ["CUSTOMER", "ADMIN"] },
  { href: "/dashboard/customer/product-orders", label: "Product orders", desc: "Marketplace purchases", roles: ["CUSTOMER", "ADMIN"] },
  { href: "/dashboard/customer/appointments", label: "Appointments", desc: "Scheduled sessions", roles: ["CUSTOMER", "ADMIN"] },
  { href: "/dashboard/freelancer/services", label: "My services", desc: "Manage your service listings", roles: ["FREELANCER", "ADMIN"] },
  { href: "/dashboard/freelancer/proposals", label: "Proposals", desc: "Track project proposals", roles: ["FREELANCER", "ADMIN"] },
  { href: "/dashboard/freelancer/bookings", label: "Freelancer bookings", desc: "Manage incoming bookings", roles: ["FREELANCER", "ADMIN"] },
  { href: "/dashboard/seller/products", label: "Products", desc: "Manage product listings", roles: ["FREELANCER", "ADMIN"], capability: "seller" },
  { href: "/dashboard/provider/appointments", label: "Provider appointments", desc: "Manage appointment requests", roles: ["FREELANCER", "ADMIN"], capability: "provider" },
  { href: "/dashboard/admin", label: "Admin overview", desc: "Moderation and platform operations", roles: ["ADMIN"] },
];

export default function DashboardPage(): React.JSX.Element {
  const { user } = useAuth();
  const { seller, provider } = useDashboardCapabilities();
  const role = user?.role;
  const links = quickLinks.filter((l) => {
    if (!role || !l.roles.includes(role)) return false;
    if (!l.capability) return true;
    if (role === "ADMIN") return true;
    const cap = l.capability === "seller" ? seller : provider;
    return cap.status === "present"; // fail-safe: hide while loading/unknown/missing
  });

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-electric-blue">Workspace</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy sm:text-4xl">
          {user?.name ? `Welcome, ${user.name.split(" ")[0]}` : "Welcome to SkillBridge"}
        </h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">
          Manage your marketplace activity from one place. Available areas depend on your account role and permissions.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Account</CardTitle>
            <CardDescription>Your signed-in identity.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <p><span className="text-muted-foreground">Name:</span> <span className="font-medium text-foreground">{user?.name ?? "Not set"}</span></p>
            <p><span className="text-muted-foreground">Email:</span> <span className="font-medium text-foreground">{user?.email ?? "-"}</span></p>
            <p><span className="text-muted-foreground">Role:</span> <span className="font-medium text-foreground">{user ? roleLabel(user.role) : "-"}</span></p>
            <Link href="/dashboard/profile" className="inline-flex text-sm font-medium text-electric-blue hover:underline">View profile</Link>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Marketplace</CardTitle>
            <CardDescription>Explore the public marketplace.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
            <Link href="/services" className="font-medium text-electric-blue hover:underline">Services</Link>
            <Link href="/projects" className="font-medium text-electric-blue hover:underline">Projects</Link>
            <Link href="/products" className="font-medium text-electric-blue hover:underline">Products</Link>
            <Link href="/appointments" className="font-medium text-electric-blue hover:underline">Appointments</Link>
            <Link href="/local" className="font-medium text-electric-blue hover:underline">Local businesses</Link>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Next step</CardTitle>
            <CardDescription>Common actions.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-sm text-muted-foreground">
            <p>Use the side navigation to open the area you need. Messages and notifications keep you updated on activity.</p>
            <div className="flex flex-wrap gap-3 pt-1">
              <Link href="/dashboard/messages" className="font-medium text-electric-blue hover:underline">Open messages</Link>
              <Link href="/dashboard/notifications" className="font-medium text-electric-blue hover:underline">Notifications</Link>
            </div>
          </CardContent>
        </Card>
      </div>

      <div>
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold text-navy">Your areas</h2>
            <p className="mt-1 text-sm text-muted-foreground">Shortcuts based on your current account role.</p>
          </div>
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {links.map((item) => (
            <Link key={item.href} href={item.href} className="group rounded-2xl border border-border bg-card p-5 shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md">
              <p className="font-semibold text-navy group-hover:text-electric-blue">{item.label}</p>
              <p className="mt-1.5 text-sm leading-6 text-muted-foreground">{item.desc}</p>
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
