import type { ReactNode } from "react";
import { RequireAuth } from "@/components/auth/require-auth";
import { DashboardShell } from "./dashboard-shell";

export default function DashboardLayout({ children }: { children: ReactNode }): React.JSX.Element {
  return (
    <RequireAuth>
      <DashboardShell>{children}</DashboardShell>
    </RequireAuth>
  );
}
