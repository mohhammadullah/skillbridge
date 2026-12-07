import { ServiceUnavailableException } from "@nestjs/common";
import type { PaymentProvider, PaymentInitiationInput, PaymentInitiationResult, RefundInput, RefundResult, WebhookVerificationInput, WebhookVerificationResult } from "./payment-provider.interface";

export class NoopPaymentProvider implements PaymentProvider {
  public readonly name = "none";

  public isConfigured(): boolean {
    return false;
  }

  public async initiatePayment(_input: PaymentInitiationInput): Promise<PaymentInitiationResult> {
    throw new ServiceUnavailableException("Payment provider is not configured. Set PAYMENT_PROVIDER and provider credentials.");
  }

  public async verifyWebhook(_input: WebhookVerificationInput): Promise<WebhookVerificationResult> {
    return { valid: false, eventId: "unconfigured", eventType: "unconfigured" };
  }

  public async refund(_input: RefundInput): Promise<RefundResult> {
    throw new ServiceUnavailableException("Payment provider is not configured.");
  }
}
