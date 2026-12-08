"use client";

import Link from "next/link";
import { useAuth } from "@/components/auth/auth-provider";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

function roleLabel(role: string): string {
  return role.charAt(0) + role.slice(1).toLowerCase();
}

const quickLinks = [
  { href: "/dashboard/messages", label: "Messages", desc: "Conversations and updates", roles: ["CUSTOMER","FREELANCER","ADMIN"] },
  { href: "/dashboard/notifications", label: "Notifications", desc: "Alerts and activity", roles: ["CUSTOMER","FREELANCER","ADMIN"] },
  { href: "/dashboard/customer/bookings", label: "Bookings", desc: "Service bookings and status", roles: ["CUSTOMER","ADMIN"] },
  { href: "/dashboard/customer/orders", label: "Orders", desc: "Order and payment tracking", roles: ["CUSTOMER","ADMIN"] },
  { href: "/dashboard/customer/product-orders", label: "Product orders", desc: "Marketplace purchases", roles: ["CUSTOMER","ADMIN"] },
  { href: "/dashboard/customer/appointments", label: "Appointments", desc: "Scheduled sessions", roles: ["CUSTOMER","ADMIN"] },
  { href: "/dashboard/freelancer/projects", label: "Projects", desc: "Find and manage project work", roles: ["FREELANCER","ADMIN"] },
  { href: "/dashboard/seller/products", label: "Products", desc: "Manage product listings", roles: ["CUSTOMER","FREELANCER","ADMIN"] },
  { href: "/dashboard/provider/appointments", label: "Provider appointments", desc: "Manage appointment requests", roles: ["CUSTOMER","FREELANCER","ADMIN"] },
  { href: "/dashboard/admin", label: "Admin overview", desc: "Moderation and platform operations", roles: ["ADMIN"] },
];

export default function DashboardPage(): React.JSX.Element {
  const { user } = useAuth();
  const role = user?.role ?? "";
  const links = quickLinks.filter((l) => l.roles.includes(role));

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm font-semibold uppercase tracking-[0.18em] text-electric-blue">Workspace</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy">
          {user?.name ? `Welcome, ${user.name.split(" ")[0]}` : "Welcome to SkillBridge"}
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
          Manage your marketplace activity from one place. Available areas depend on your account role and permissions.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Account</CardTitle>
            <CardDescription>Your signed-in identity.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <p><span className="text-muted-foreground">Email:</span> <span className="font-medium text-foreground">{user?.email}</span></p>
            <p><span className="text-muted-foreground">Role:</span> <span className="font-medium text-foreground">{user ? roleLabel(user.role) : "-"}</span></p>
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
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Quick access</CardTitle>
            <CardDescription>Common next steps.</CardDescription>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            {user?.role === "ADMIN" ? "Use the navigation to manage finance, moderation, and reconciliation." : "Use the navigation to open your active work areas."}
          </CardContent>
        </Card>
      </div>

      <div>
        <h2 className="text-xl font-semibold text-navy">Your areas</h2>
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