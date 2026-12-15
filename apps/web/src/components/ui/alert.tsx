import * as React from "react";
import { cn } from "@/lib/utils";

type AlertVariant = "default" | "destructive" | "success" | "warning";

const styles: Record<AlertVariant, string> = {
  default: "border-border bg-muted/60 text-foreground",
  destructive: "border-red-200 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950 dark:text-red-200",
  success: "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-200",
  warning: "border-accent/40 bg-accent-soft text-foreground",
};

export function Alert({ className, variant = "default", ...props }: React.HTMLAttributes<HTMLDivElement> & { variant?: AlertVariant }) {
  return <div role="alert" className={cn("rounded-xl border px-4 py-3 text-sm leading-6", styles[variant], className)} {...props} />;
}
