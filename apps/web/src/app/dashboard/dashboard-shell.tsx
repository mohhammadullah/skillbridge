"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { useState } from "react";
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
  { href: "/dashboard/freelancer/proposals", label: "Proposals", roles: ["FREELANCER", "ADMIN"] },
  { href: "/dashboard/seller/products", label: "My Products", roles: ["CUSTOMER", "FREELANCER", "ADMIN"] },
  { href: "/dashboard/seller/orders", label: "Seller Orders", roles: ["CUSTOMER", "FREELANCER", "ADMIN"] },
  { href: "/dashboard/customer/cart", label: "Cart", roles: ["CUSTOMER", "ADMIN"] },
  { href: "/dashboard/customer/product-orders", label: "Product Orders", roles: ["CUSTOMER", "ADMIN"] },
  { href: "/dashboard/customer/appointments", label: "Appointments", roles: ["CUSTOMER", "ADMIN"] },
  { href: "/dashboard/provider/appointment-services", label: "Appointment Services", roles: ["CUSTOMER","FREELANCER","ADMIN"] },
  { href: "/dashboard/provider/availability", label: "Availability", roles: ["CUSTOMER","FREELANCER","ADMIN"] },
  { href: "/dashboard/provider/appointments", label: "Provider Appts", roles: ["CUSTOMER","FREELANCER","ADMIN"] },
  { href: "/dashboard/business/profile", label: "My Business", roles: ["CUSTOMER","FREELANCER","ADMIN"] },
  { href: "/dashboard/business/team", label: "Business Team", roles: ["CUSTOMER","FREELANCER","ADMIN"] },
  { href: "/dashboard/admin/local-businesses", label: "Local Businesses", roles: ["ADMIN"] },
  { href: "/dashboard/customer/disputes", label: "Disputes", roles: ["CUSTOMER", "FREELANCER", "ADMIN"] },
  { href: "/dashboard/freelancer", label: "Freelancer", roles: ["FREELANCER", "ADMIN"] },
  { href: "/dashboard/freelancer/earnings", label: "Earnings", roles: ["FREELANCER", "ADMIN"] },
  { href: "/dashboard/seller/earnings", label: "Seller Earnings", roles: ["FREELANCER", "ADMIN"] },
  { href: "/dashboard/provider/earnings", label: "Provider Earnings", roles: ["FREELANCER", "ADMIN"] },
  { href: "/dashboard/provider/verification", label: "Verification", roles: ["FREELANCER", "CUSTOMER", "ADMIN"] },
  { href: "/dashboard/messages", label: "Messages", roles: ["CUSTOMER", "FREELANCER", "ADMIN"] },
  { href: "/dashboard/notifications", label: "Notifications", roles: ["CUSTOMER", "FREELANCER", "ADMIN"] },
  { href: "/dashboard/admin", label: "Admin", roles: ["ADMIN"] },
  { href: "/dashboard/admin/payments", label: "Finance", roles: ["ADMIN"] },
  { href: "/dashboard/admin/reconciliation", label: "Reconciliation", roles: ["ADMIN"] },
  { href: "/dashboard/admin/reviews", label: "Reviews", roles: ["ADMIN"] },
  { href: "/dashboard/admin/reports", label: "Reports", roles: ["ADMIN"] },
  { href: "/dashboard/admin/disputes", label: "Disputes", roles: ["ADMIN"] },
  { href: "/dashboard/admin/verifications", label: "Verifications", roles: ["ADMIN"] },
  { href: "/dashboard/admin/audit-logs", label: "Audit Logs", roles: ["ADMIN"] },
];

function roleLabel(role: string): string {
  return role.charAt(0) + role.slice(1).toLowerCase();
}

export function DashboardShell({ children }: { children: ReactNode }): React.JSX.Element {
  const pathname = usePathname();
  const router = useRouter();
  const { user, logout } = useAuth();
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const handleLogout = async (): Promise<void> => {
    setIsLoggingOut(true);
    try {
      await logout();
      router.push("/login");
      router.refresh();
    } finally {
      setIsLoggingOut(false);
    }
  };

  return (
    <div className="min-h-screen bg-[linear-gradient(180deg,#f8fafc_0%,#f1f5f9_100%)]">
      <header className="border-border/80 bg-card/90 sticky top-0 z-20 border-b backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-4">
            <Link href="/dashboard" className="flex items-center gap-3">
              <span className="bg-navy text-primary-foreground flex h-9 w-9 items-center justify-center rounded-xl text-xs font-bold">SB</span>
              <span className="text-navy font-semibold tracking-tight">{APP.name}</span>
            </Link>
            <nav className="hidden items-center gap-1 md:flex" aria-label="Dashboard navigation">
              {NAV_ITEMS.filter((item) => (user ? item.roles.includes(user.role) : false)).map((item) => {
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
            </nav>
          </div>

          <div className="flex items-center gap-3">
            {user ? (
              <div className="hidden text-right sm:block">
                <p className="text-navy text-sm font-medium">{user.name ?? user.email}</p>
                <p className="text-muted-foreground text-xs">{roleLabel(user.role)}</p>
              </div>
            ) : null}
            <Button variant="outline" size="sm" onClick={() => void handleLogout()} disabled={isLoggingOut}>
              {isLoggingOut ? "Signing out..." : "Sign out"}
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8">{children}</main>
    </div>
  );
}
