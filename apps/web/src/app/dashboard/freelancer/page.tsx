import Link from "next/link";
import type { ReactNode } from "react";
import { RequireAuth } from "@/components/auth/require-auth";
import { Button } from "@/components/ui/button";
import { DashboardPageHeader } from "@/components/ui/dashboard-page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Icon, type IconName } from "@/components/ui/icon";

const links: Array<{ href: string; label: string; desc: string; icon: IconName }> = [
  { href: "/dashboard/freelancer/bookings", label: "Booking requests", desc: "Respond to new requests first", icon: "calendarCheck" },
  { href: "/dashboard/freelancer/orders", label: "Orders", desc: "Delivery and order progress", icon: "file" },
  { href: "/dashboard/freelancer/services", label: "Services", desc: "Manage listings and submissions", icon: "layers" },
  { href: "/dashboard/freelancer/proposals", label: "Proposals", desc: "Project proposals you submitted", icon: "fileCheck" },
  { href: "/dashboard/freelancer/contracts", label: "Contracts", desc: "Contract terms and status", icon: "briefcase" },
  { href: "/dashboard/freelancer/availability", label: "Availability", desc: "Schedule and exceptions", icon: "clock" },
  { href: "/dashboard/freelancer/earnings", label: "Earnings", desc: "Earnings and payout balance", icon: "wallet" },
  { href: "/dashboard/ai-chat", label: "AI Assistant", desc: "Ask for help growing your work", icon: "bot" },
];

export default function FreelancerDashboardPage(): ReactNode {
  return (
    <RequireAuth roles={["FREELANCER", "ADMIN"]}>
      <div className="space-y-6">
        <DashboardPageHeader
          kicker="Freelancer"
          title="Freelancer workspace"
          description="Manage services, bookings, proposals, contracts, orders, and earnings."
          actions={<Button asChild><Link href="/dashboard/freelancer/services/new">Create service</Link></Button>}
        />
        <Card>
          <CardHeader><CardTitle as="h2" className="text-lg">Quick actions</CardTitle><CardDescription>Common freelancer tasks.</CardDescription></CardHeader>
          <CardContent className="flex flex-wrap gap-3">
            <Button asChild><Link href="/dashboard/freelancer/services/new">Create service</Link></Button>
            <Button variant="outline" asChild><Link href="/dashboard/freelancer/availability">Availability</Link></Button>
            <Button variant="outline" asChild><Link href="/dashboard/freelancer/bookings">Booking requests</Link></Button>
            <Button variant="outline" asChild><Link href="/dashboard/freelancer/proposals">My proposals</Link></Button>
          </CardContent>
        </Card>
        <div><h2 className="text-xl font-semibold text-navy">Your areas</h2><p className="mt-1 text-sm text-muted-foreground">Open a workspace area to manage your work.</p><div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{links.map((item)=>(<Link key={item.href} href={item.href} className="card-lift group rounded-2xl border border-border bg-card p-5 shadow-sm"><p className="flex items-center gap-2.5 font-semibold text-navy"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent-soft text-primary"><Icon name={item.icon} className="h-[18px] w-[18px]" /></span><span className="group-hover:text-primary">{item.label}</span></p><p className="mt-2.5 text-sm leading-6 text-muted-foreground">{item.desc}</p></Link>))}</div></div>
      </div>
    </RequireAuth>
  );
}
