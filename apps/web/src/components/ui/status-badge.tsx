import { Badge } from "@/components/ui/badge";
import type { BadgeVariant } from "@/components/ui/badge";

/**
 * Canonical status→tone mapping (Wave 0). Every page should render status
 * through StatusBadge/statusTone instead of local tone helpers so the same
 * status always wears the same color.
 */
const SUCCESS = new Set(["COMPLETED", "APPROVED", "PAID", "SUCCEEDED", "ACTIVE", "PUBLISHED", "DELIVERED", "RESOLVED", "CONFIRMED", "VERIFIED", "PAYEE_WON", "ACCEPTED", "RESPONDED"]);
const WARNING = new Set(["REQUESTED", "PENDING", "PENDING_APPROVAL", "PROCESSING", "INITIATED", "IN_PROGRESS", "SHIPPED", "SUBMITTED", "CREATED", "OPEN", "UNDER_REVIEW", "PARTIALLY_REFUNDED", "EXPIRED", "NEEDS_INFORMATION", "OVERDUE", "REVISION_REQUESTED", "PENDING_ACCEPTANCE", "SHORTLISTED"]);
const DANGER = new Set(["FAILED", "REJECTED", "CANCELLED", "CANCELED", "DECLINED", "REFUNDED", "SUSPENDED", "BLOCKED", "NO_SHOW", "REJECTED_BY_PROVIDER", "SPAM"]);
const INFO = new Set(["AWAITING_CUSTOMER", "AWAITING_PROVIDER", "INFO", "INFORMATION"]);

export function statusTone(status: string): BadgeVariant {
  const s = status.trim().toUpperCase();
  if (SUCCESS.has(s)) return "success";
  if (WARNING.has(s)) return "warning";
  if (DANGER.has(s)) return "danger";
  if (INFO.has(s)) return "info";
  return "muted";
}

export function statusLabel(status: string): string {
  return status.trim().replaceAll("_", " ");
}

export function StatusBadge({ status, className, children }: { status: string; className?: string; children?: React.ReactNode }) {
  return (
    <Badge variant={statusTone(status)} className={className}>
      {children ?? statusLabel(status)}
    </Badge>
  );
}
