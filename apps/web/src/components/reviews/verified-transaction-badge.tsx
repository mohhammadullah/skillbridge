export type ReviewSourceKind = "ORDER" | "BOOKING" | "PRODUCT_ORDER";

/**
 * REV-02 verified-transaction indicator. Shown only when the review was
 * created through the server-side eligibility gate (completed order /
 * completed booking / delivered product order). Distinct from the
 * "Verified provider" identity badge.
 */
export function VerifiedTransactionBadge({ sourceKind, verifiedTransaction }: { sourceKind?: ReviewSourceKind | null; verifiedTransaction?: boolean | null }) {
  if (!verifiedTransaction) return null;
  const label =
    sourceKind === "PRODUCT_ORDER" ? "Verified purchase" : sourceKind === "BOOKING" ? "Verified booking" : "Verified transaction";
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
      <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true"><path d="m5 12 4 4 10-10" /></svg>
      {label}
    </span>
  );
}

export function reviewSourceLabel(review: {
  sourceKind?: ReviewSourceKind | null;
  order?: { orderNumber: string } | null;
  bookingId?: string | null;
  productOrder?: { orderNumber: string } | null;
  productOrderId?: string | null;
}): string {
  if (review.sourceKind === "PRODUCT_ORDER" || review.productOrder) return review.productOrder ? `Product order ${review.productOrder.orderNumber}` : "Product order";
  if (review.sourceKind === "BOOKING" || review.bookingId) return "Service booking";
  if (review.order) return `Order ${review.order.orderNumber}`;
  return "Review";
}
