import * as React from "react";
import { cn } from "@/lib/utils";

export type BadgeVariant = "default" | "muted" | "success" | "warning" | "danger" | "info";

const styles: Record<BadgeVariant, string> = {
  default: "bg-blue-50 text-electric-blue border-blue-100 dark:bg-blue-950 dark:text-blue-300 dark:border-blue-900",
  muted: "bg-muted text-muted-foreground border-border",
  success: "bg-emerald-50 text-emerald-700 border-emerald-100 dark:bg-emerald-950 dark:text-emerald-300 dark:border-emerald-900",
  warning: "bg-amber-50 text-amber-700 border-amber-100 dark:bg-amber-950 dark:text-amber-300 dark:border-amber-900",
  danger: "bg-red-50 text-red-700 border-red-100 dark:bg-red-950 dark:text-red-300 dark:border-red-900",
  info: "bg-sky-50 text-sky-700 border-sky-100 dark:bg-sky-950 dark:text-sky-300 dark:border-sky-900",
};

export function Badge({ className, variant = "muted", ...props }: React.HTMLAttributes<HTMLSpanElement> & { variant?: BadgeVariant }) {
  return <span className={cn("inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] font-semibold", className, styles[variant])} {...props} />;
}
