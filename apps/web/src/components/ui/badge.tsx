import * as React from "react";
import { cn } from "@/lib/utils";

export type BadgeVariant = "default" | "muted" | "success" | "warning" | "danger";

const styles: Record<BadgeVariant, string> = {
  default: "bg-blue-50 text-electric-blue border-blue-100",
  muted: "bg-slate-100 text-slate-600 border-slate-200",
  success: "bg-emerald-50 text-emerald-700 border-emerald-100",
  warning: "bg-amber-50 text-amber-700 border-amber-100",
  danger: "bg-red-50 text-red-700 border-red-100",
};

export function Badge({ className, variant = "muted", ...props }: React.HTMLAttributes<HTMLSpanElement> & { variant?: BadgeVariant }) {
  return <span className={cn("inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] font-semibold", className, styles[variant])} {...props} />;
}
