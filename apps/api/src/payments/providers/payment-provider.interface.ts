export interface PaymentInitiationInput {
  paymentId: string;
  orderId: string;
  amountCents: number;
  currency: string;
  description: string;
  customerEmail: string;
  customerName: string | null;
  idempotencyKey: string;
  /** Optional per-payment browser return URLs. Service layer must allowlist-
   *  validate these before passing; providers may ignore them (fallback env). */
  successUrl?: string;
  cancelUrl?: string;
}

export interface PaymentInitiationResult {
  provider: string;
  providerReference?: string;
  providerSessionId?: string;
  checkoutUrl?: string;
  raw?: unknown;
}

export interface WebhookVerificationInput {
  rawBody: string;
  headers: Record<string, string | string[] | undefined>;
  payload: unknown;
}

export interface WebhookVerificationResult {
  valid: boolean;
  eventId: string;
  eventType: string;
  providerReference?: string;
  status?: "SUCCEEDED" | "FAILED" | "CANCELLED";
  amountCents?: number;
  currency?: string;
  riskLevel?: string;
  riskTitle?: string;
  verifySignValid?: boolean;
}

export interface RefundInput {
  paymentProviderReference: string;
  amountCents: number;
  currency: string;
  reason?: string;
  idempotencyKey: string;
}

export interface RefundResult {
  providerRefundId?: string;
  status: "SUCCEEDED" | "FAILED" | "PROCESSING";
  raw?: unknown;
}

export interface ValidationInput {
  valId: string;
  tranId: string;
}

export interface PaymentProvider {
  readonly name: string;
  isConfigured(): boolean;
  /** True only for sandbox/test credentials (e.g. Stripe sk_test_). Payments
   *  created through a test-mode provider are flagged isTestMode and kept out
   *  of real payout balances and real financial reporting. */
  isTestMode?: () => boolean;
  initiatePayment(input: PaymentInitiationInput): Promise<PaymentInitiationResult>;
  verifyWebhook(input: WebhookVerificationInput): Promise<WebhookVerificationResult>;
  validateTransaction(input: ValidationInput): Promise<WebhookVerificationResult>;
  refund(input: RefundInput): Promise<RefundResult>;
}
