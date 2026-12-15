"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import type { ReactNode } from "react";
import { useAuth } from "@/components/auth/auth-provider";
import type { UserRole } from "@/lib/auth/types";

interface RequireAuthProps {
  children: ReactNode;
  roles?: UserRole[];
}

export function RequireAuth({ children, roles }: RequireAuthProps): React.JSX.Element {
  const router = useRouter();
  const { status, user } = useAuth();

  useEffect(() => {
    if (status === "unauthenticated") {
      router.replace("/login");
    }
  }, [router, status]);

  useEffect(() => {
    if (status === "authenticated" && roles && user && !roles.includes(user.role)) {
      router.replace("/dashboard");
    }
  }, [roles, router, status, user]);

  if (status === "loading") {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <div className="text-muted-foreground flex items-center gap-3 text-sm" role="status" aria-live="polite">
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-primary border-t-transparent motion-reduce:animate-none" />
          Checking your session...
        </div>
      </div>
    );
  }

  if (status === "unauthenticated" || !user) {
    return <div className="min-h-[40vh]" aria-hidden="true" />;
  }

  if (roles && !roles.includes(user.role)) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <p className="text-muted-foreground text-sm">Redirecting...</p>
      </div>
    );
  }

  return <>{children}</>;
}
