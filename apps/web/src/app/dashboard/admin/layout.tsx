import type { ReactNode } from "react";
import { RequireRole } from "@/components/auth/require-role";

export default function SectionLayout({ children }: { children: ReactNode }): React.JSX.Element {
  return <RequireRole allowed={["ADMIN"] as const}>{children}</RequireRole>;
}
