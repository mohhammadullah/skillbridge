import { createHmac, timingSafeEqual } from "node:crypto";
import { ServiceUnavailableException } from "@nestjs/common";
import type { PaymentProvider, PaymentInitiationInput, PaymentInitiationResult, RefundInput, RefundResult, WebhookVerificationInput, WebhookVerificationResult } from "./payment-provider.interface";

/**
 * SSLCommerz adapter skeleton (Bangladesh). Real calls require credentials.
 * This adapter does NOT fake success. When credentials are missing, initiation/refund fail clearly.
 * Webhook verification uses HMAC-SHA256 over the raw body with configured secret when provided.
 */
export class SslCommerzPaymentProvider implements PaymentProvider {
  public readonly name = "sslcommerz";
  private readonly storeId: string;
  private readonly storePassword: string;
  private readonly webhookSecret: string;


  public constructor(env: NodeJS.ProcessEnv) {
    this.storeId = env.SSLCOMMERZ_STORE_ID ?? "";
    this.storePassword = env.SSLCOMMERZ_STORE_PASSWORD ?? "";
    this.webhookSecret = env.SSLCOMMERZ_WEBHOOK_SECRET ?? "";

  }

  public isConfigured(): boolean {
    return Boolean(this.storeId && this.storePassword);
  }

  public async initiatePayment(_input: PaymentInitiationInput): Promise<PaymentInitiationResult> {
    if (!this.isConfigured()) {
      throw new ServiceUnavailableException("SSLCommerz is not configured. Set SSLCOMMERZ_STORE_ID and SSLCOMMERZ_STORE_PASSWORD.");
    }
    // Real gateway integration requires merchant credentials and a server-to-server initiation call.
    // We intentionally do not fabricate a checkout URL or success.
    throw new ServiceUnavailableException("SSLCommerz live initiation is not enabled in this environment. Configure verified credentials and complete provider integration before collecting payments.");
  }

  public async verifyWebhook(input: WebhookVerificationInput): Promise<WebhookVerificationResult> {
    if (!this.webhookSecret) {
      return { valid: false, eventId: "", eventType: "unknown" };
    }
    const signatureHeader = input.headers["x-sslcommerz-signature"];
    const signature = Array.isArray(signatureHeader) ? signatureHeader[0] : signatureHeader;
    if (!signature) return { valid: false, eventId: "", eventType: "unknown" };

    const expected = createHmac("sha256", this.webhookSecret).update(input.rawBody).digest("hex");
    const a = Buffer.from(expected);
    const b = Buffer.from(signature);
    const valid = a.length === b.length && timingSafeEqual(a, b);

    const body = (input.payload ?? {}) as Record<string, unknown>;
    const eventId = String(body["tran_id"] ?? body["event_id"] ?? "");
    const eventType = String(body["status"] ?? body["event_type"] ?? "unknown");
    const statusRaw = String(body["status"] ?? "").toUpperCase();
    const status = statusRaw === "VALID" || statusRaw === "SUCCEEDED" ? "SUCCEEDED" : statusRaw === "FAILED" ? "FAILED" : statusRaw === "CANCELLED" ? "CANCELLED" : undefined;

    return {
      valid: valid && Boolean(eventId),
      eventId,
      eventType,
      providerReference: typeof body["tran_id"] === "string" ? body["tran_id"] : undefined,
      status,
      amountCents: typeof body["amount_cents"] === "number" ? body["amount_cents"] : undefined,
      currency: typeof body["currency"] === "string" ? body["currency"] : undefined,
    };
  }

  public async refund(_input: RefundInput): Promise<RefundResult> {
    if (!this.isConfigured()) {
      throw new ServiceUnavailableException("SSLCommerz is not configured.");
    }
    throw new ServiceUnavailableException("SSLCommerz refund API is not enabled in this environment. Configure verified credentials before processing refunds.");
  }
}
