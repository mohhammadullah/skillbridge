import Link from "next/link";
import type { ReactNode } from "react";
import { RequireAuth } from "@/components/auth/require-auth";
import { Button } from "@/components/ui/button";
import { DashboardPageHeader } from "@/components/ui/dashboard-page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Icon, type IconName } from "@/components/ui/icon";

const links: Array<{ href: string; label: string; desc: string; icon: IconName }> = [
  { href: "/dashboard/customer/bookings", label: "Bookings", desc: "Service bookings and status", icon: "calendarCheck" },
  { href: "/dashboard/customer/orders", label: "Orders", desc: "Service orders and delivery", icon: "file" },
  { href: "/dashboard/customer/contracts", label: "Contracts", desc: "Contract terms and actions", icon: "fileCheck" },
  { href: "/dashboard/customer/appointments", label: "Appointments", desc: "Scheduled sessions", icon: "calendar" },
  { href: "/dashboard/customer/product-orders", label: "Product orders", desc: "Marketplace purchases", icon: "box" },
  { href: "/dashboard/customer/cart", label: "Cart", desc: "Items ready for checkout", icon: "cart" },
  { href: "/dashboard/customer/payments", label: "Payments & refunds", desc: "Payment history and refund requests", icon: "wallet" },
  { href: "/dashboard/customer/disputes", label: "Disputes", desc: "Dispute cases and updates", icon: "shield" },
  { href: "/dashboard/customer/reviews", label: "Reviews", desc: "Your submitted reviews", icon: "star" },
  { href: "/dashboard/customer/reports", label: "Reports", desc: "Reports you submitted", icon: "flag" },
  { href: "/dashboard/ai-chat", label: "AI Assistant", desc: "Ask for help navigating SkillBridge", icon: "bot" },
];

export default function CustomerDashboardPage(): ReactNode {
  return (
    <RequireAuth roles={["CUSTOMER", "ADMIN"]}>
      <div className="space-y-6">
        <DashboardPageHeader kicker="Customer" title="Customer workspace" description="Manage bookings, orders, appointments, purchases, payments, and account activity from one place." />

        <Card>
          <CardHeader>
            <CardTitle as="h2" className="text-lg">Quick actions</CardTitle>
            <CardDescription>Jump to common customer tasks.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-3">
            <Button asChild><Link href="/services">Browse services</Link></Button>
            <Button variant="outline" asChild><Link href="/products">Browse products</Link></Button>
            <Button variant="outline" asChild><Link href="/appointments">Book appointment</Link></Button>
            <Button variant="outline" asChild><Link href="/projects">Browse projects</Link></Button>
          </CardContent>
        </Card>

        <div>
          <h2 className="text-xl font-semibold text-navy">Your areas</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {links.map((item) => (
              <Link key={item.href} href={item.href} className="card-lift group rounded-2xl border border-border bg-card p-5 shadow-sm">
                <p className="flex items-center gap-2.5 font-semibold text-navy">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent-soft text-primary">
                    <Icon name={item.icon} className="h-[18px] w-[18px]" />
                  </span>
                  <span className="group-hover:text-primary">{item.label}</span>
                </p>
                <p className="mt-2.5 text-sm leading-6 text-muted-foreground">{item.desc}</p>
              </Link>
            ))}
          </div>
        </div>
      </div>
    </RequireAuth>
  );
}
