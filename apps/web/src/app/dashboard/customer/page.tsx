import Link from "next/link";
import type { ReactNode } from "react";
import { RequireAuth } from "@/components/auth/require-auth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const links = [
  { href: "/dashboard/customer/bookings", label: "Bookings", desc: "Service bookings and status" },
  { href: "/dashboard/customer/orders", label: "Orders", desc: "Service orders and delivery" },
  { href: "/dashboard/customer/contracts", label: "Contracts", desc: "Contract terms and actions" },
  { href: "/dashboard/customer/appointments", label: "Appointments", desc: "Scheduled sessions" },
  { href: "/dashboard/customer/product-orders", label: "Product orders", desc: "Marketplace purchases" },
  { href: "/dashboard/customer/cart", label: "Cart", desc: "Items ready for checkout" },
  { href: "/dashboard/customer/payments", label: "Payments & refunds", desc: "Payment history and refund requests" },
  { href: "/dashboard/customer/disputes", label: "Disputes", desc: "Dispute cases and updates" },
  { href: "/dashboard/customer/reviews", label: "Reviews", desc: "Your submitted reviews" },
  { href: "/dashboard/customer/reports", label: "Reports", desc: "Reports you submitted" },
];

export default function CustomerDashboardPage(): ReactNode {
  return (
    <RequireAuth roles={["CUSTOMER", "ADMIN"]}>
      <div className="space-y-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-electric-blue">Customer</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy sm:text-4xl">Customer workspace</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
            Manage bookings, orders, appointments, purchases, payments, and account activity from one place.
          </p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Quick actions</CardTitle>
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
              <Link key={item.href} href={item.href} className="group rounded-2xl border border-border bg-card p-5 shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md">
                <p className="font-semibold text-navy group-hover:text-electric-blue">{item.label}</p>
                <p className="mt-1.5 text-sm leading-6 text-muted-foreground">{item.desc}</p>
              </Link>
            ))}
          </div>
        </div>
      </div>
    </RequireAuth>
  );
}
