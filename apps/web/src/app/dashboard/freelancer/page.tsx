import Link from "next/link";
import type { ReactNode } from "react";
import { RequireAuth } from "@/components/auth/require-auth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const links = [
  { href: "/dashboard/freelancer/services", label: "Services", desc: "Manage listings and submissions" },
  { href: "/dashboard/freelancer/bookings", label: "Bookings", desc: "Requests and upcoming sessions" },
  { href: "/dashboard/freelancer/availability", label: "Availability", desc: "Schedule and exceptions" },
  { href: "/dashboard/freelancer/proposals", label: "Proposals", desc: "Project proposals you submitted" },
  { href: "/dashboard/freelancer/contracts", label: "Contracts", desc: "Contract terms and status" },
  { href: "/dashboard/freelancer/orders", label: "Orders", desc: "Delivery and order progress" },
  { href: "/dashboard/freelancer/earnings", label: "Earnings", desc: "Earnings and payout balance" },
];

export default function FreelancerDashboardPage(): ReactNode {
  return (
    <RequireAuth roles={["FREELANCER", "ADMIN"]}>
      <div className="space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-electric-blue">Freelancer</p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy sm:text-4xl">Freelancer workspace</h1>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">Manage services, bookings, proposals, contracts, orders, and earnings.</p>
          </div>
          <Button asChild><Link href="/dashboard/freelancer/services/new">Create service</Link></Button>
        </div>
        <Card>
          <CardHeader><CardTitle className="text-lg">Quick actions</CardTitle><CardDescription>Common freelancer tasks.</CardDescription></CardHeader>
          <CardContent className="flex flex-wrap gap-3">
            <Button asChild><Link href="/dashboard/freelancer/services/new">Create service</Link></Button>
            <Button variant="outline" asChild><Link href="/dashboard/freelancer/availability">Availability</Link></Button>
            <Button variant="outline" asChild><Link href="/dashboard/freelancer/bookings">Booking requests</Link></Button>
            <Button variant="outline" asChild><Link href="/dashboard/freelancer/proposals">My proposals</Link></Button>
          </CardContent>
        </Card>
        <div><h2 className="text-xl font-semibold text-navy">Your areas</h2><p className="mt-1 text-sm text-muted-foreground">Open a workspace area to manage your work.</p><div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{links.map((item)=>(<Link key={item.href} href={item.href} className="group rounded-2xl border border-border bg-card p-5 shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md"><p className="font-semibold text-navy group-hover:text-electric-blue">{item.label}</p><p className="mt-1.5 text-sm leading-6 text-muted-foreground">{item.desc}</p></Link>))}</div></div>
      </div>
    </RequireAuth>
  );
}
