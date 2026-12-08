"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { useAuth } from "@/components/auth/auth-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { UserRole } from "@/lib/auth/types";

export function RequireRole({
  allowed,
  children,
}: {
  allowed: readonly UserRole[];
  children: ReactNode;
}): React.JSX.Element {
  const { user, isLoading } = useAuth();

  if (isLoading) {
    return <p className="text-muted-foreground text-sm">Checking access...</p>;
  }

  if (!user || !allowed.includes(user.role)) {
    return (
      <Card className="max-w-xl">
        <CardHeader>
          <CardTitle>Access denied</CardTitle>
          <CardDescription>You do not have permission to view this area.</CardDescription>
        </CardHeader>
        <CardContent className="flex gap-3">
          <Button asChild variant="outline">
            <Link href="/dashboard">Go to dashboard</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  return <>{children}</>;
}
