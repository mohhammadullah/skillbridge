import * as React from "react";
import { cn } from "@/lib/utils";

/** Loading placeholder (Wave 0 primitive). Decorative: hidden from AT; motion-safe. */
export function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div aria-hidden="true" className={cn("animate-pulse rounded-xl bg-muted motion-reduce:animate-none", className)} {...props} />;
}
