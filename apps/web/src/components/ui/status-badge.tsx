import { Badge } from "@/components/ui/badge";
import type { BadgeVariant } from "@/components/ui/badge";

const SUCCESS = new Set(["COMPLETED", "APPROVED", "PAID", "SUCCEEDED", "ACTIVE", "PUBLISHED", "DELIVERED", "RESOLVED", "CONFIRMED"]);
const WARNING = new Set(["REQUESTED", "PENDING", "PENDING_APPROVAL", "PROCESSING", "INITIATED", "IN_PROGRESS", "SHIPPED", "SUBMITTED", "CREATED", "OPEN", "UNDER_REVIEW", "AWAITING_CUSTOMER", "AWAITING_PROVIDER", "PARTIALLY_REFUNDED"]);
const DANGER = new Set(["FAILED", "REJECTED", "CANCELLED", "CANCELED", "DECLINED", "REFUNDED"]);

export function statusTone(status: string): BadgeVariant {
  const s = status.trim().toUpperCase();
  if (SUCCESS.has(s)) return "success";
  if (WARNING.has(s)) return "warning";
  if (DANGER.has(s)) return "danger";
  return "muted";
}

export function statusLabel(status: string): string {
  return status.trim().replaceAll("_", " ");
}

export function StatusBadge({ status, className }: { status: string; className?: string }) {
  return (
    <Badge variant={statusTone(status)} className={className}>
      {statusLabel(status)}
    </Badge>
  );
}
