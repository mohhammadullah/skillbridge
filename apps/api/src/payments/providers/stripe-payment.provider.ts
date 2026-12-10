import { BadRequestException, ServiceUnavailableException } from "@nestjs/common";
import Stripe from "stripe";
import type { PaymentProvider, PaymentInitiationInput, PaymentInitiationResult, RefundInput, RefundResult, WebhookVerificationInput, WebhookVerificationResult } from "./payment-provider.interface";

/**
 * Minimal structural subset of the Stripe SDK used by this adapter.
 * Injection lets unit tests supply a mock client (no network, no real keys).
 */
export interface StripeCheckoutClientLike {
  checkout: {
    sessions: {
      create: (params: Stripe.Checkout.SessionCreateParams, options?: { idempotencyKey?: string }) => Promise<Stripe.Checkout.Session>;
      retrieve: (id: string) => Promise<Stripe.Checkout.Session>;
    };
  };
  webhooks: {
    constructEvent: (payload: string | Buffer, signature: string, secret: string) => Stripe.Event;
  };
}

/**
 * Stripe Checkout adapter (staging preparation, Phase 15E.0).
 * - Server-created Checkout Sessions only; amount/currency are server-derived
 *   from the persisted payment (service layer) and re-asserted here: BDT only.
 * - Browser return URLs are NOT authoritative. Settlement happens only via
 *   signature-verified webhooks (`checkout.session.*`), verified with the
 *   official SDK's `constructEvent` against the raw request body.
 * - Test/sandbox fail-closed: a live secret key is refused unless
 *   STRIPE_ALLOW_LIVE=true is explicitly set, and live-mode events are
 *   rejected unless live mode is explicitly allowed.
 * - Refunds stay manual (existing admin flow); this adapter never moves money.
 */
export class StripePaymentProvider implements PaymentProvider {
  public readonly name = "stripe";
  private readonly secretKey: string;
  private readonly webhookSecret: string;
  private readonly successUrl: string;
  private readonly cancelUrl: string;
  private readonly allowLive: boolean;
  private readonly injectedClient?: StripeCheckoutClientLike;
  private client?: StripeCheckoutClientLike;

  public constructor(env: NodeJS.ProcessEnv, client?: StripeCheckoutClientLike) {
    this.secretKey = env.STRIPE_SECRET_KEY ?? "";
    this.webhookSecret = env.STRIPE_WEBHOOK_SECRET ?? "";
    this.successUrl = env.STRIPE_SUCCESS_URL ?? "";
    this.cancelUrl = env.STRIPE_CANCEL_URL ?? "";
    this.allowLive = (env.STRIPE_ALLOW_LIVE ?? "false").toLowerCase() === "true";
    this.injectedClient = client;
  }

  public isConfigured(): boolean {
    if (!this.secretKey || !this.webhookSecret || !this.successUrl || !this.cancelUrl) return false;
    // Fail closed: never silently use a live key. Live processing requires an
    // explicit STRIPE_ALLOW_LIVE=true; test deployments use sk_test_ keys.
    if (this.secretKey.startsWith("sk_live_") && !this.allowLive) return false;
    return true;
  }

  public isTestMode(): boolean {
    return this.secretKey.startsWith("sk_test_");
  }

  private getClient(): StripeCheckoutClientLike {
    if (this.injectedClient) return this.injectedClient;
    if (!this.client) {
      this.client = new Stripe(this.secretKey) as unknown as StripeCheckoutClientLike;
    }
    return this.client;
  }

  public async initiatePayment(input: PaymentInitiationInput): Promise<PaymentInitiationResult> {
    if (!this.isConfigured()) {
      throw new ServiceUnavailableException("Stripe is not configured. Set STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, STRIPE_SUCCESS_URL and STRIPE_CANCEL_URL.");
    }
    if ((input.currency ?? "").trim().toUpperCase() !== "BDT") {
      throw new BadRequestException("Only BDT payments are supported");
    }
    if (!Number.isInteger(input.amountCents) || input.amountCents <= 0) {
      throw new BadRequestException("Invalid payment amount");
    }

    const session = await this.getClient().checkout.sessions.create(
      {
        mode: "payment",
        success_url: input.successUrl?.trim() || this.successUrl,
        cancel_url: input.cancelUrl?.trim() || this.cancelUrl,
        client_reference_id: input.paymentId,
        metadata: { paymentId: input.paymentId, orderId: input.orderId },
        expires_at: Math.floor(Date.now() / 1000) + 35 * 60,
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: "bdt",
              unit_amount: input.amountCents,
              product_data: { name: (input.description ?? "SkillBridge payment").slice(0, 250) },
            },
          },
        ],
      },
      { idempotencyKey: input.idempotencyKey.slice(0, 255) },
    );

    if (!session.url) {
      throw new ServiceUnavailableException("Stripe could not initialize payment session.");
    }
    return {
      provider: this.name,
      providerReference: session.id,
      providerSessionId: session.id,
      checkoutUrl: session.url,
      raw: {
        id: session.id,
        status: session.status,
        payment_status: session.payment_status,
        amount_total: session.amount_total,
        currency: session.currency,
      },
    };
  }

  private mapSession(session: Stripe.Checkout.Session, eventType: string): { status?: "SUCCEEDED" | "FAILED" | "CANCELLED"; amountCents?: number; currency?: string } {
    const amountCents = typeof session.amount_total === "number" ? session.amount_total : undefined;
    const currency = typeof session.currency === "string" && session.currency.length > 0 ? session.currency.toUpperCase() : undefined;
    if (eventType === "checkout.session.async_payment_succeeded") return { status: "SUCCEEDED", amountCents, currency };
    if (eventType === "checkout.session.async_payment_failed") return { status: "FAILED", amountCents, currency };
    if (eventType === "checkout.session.expired") return { status: "CANCELLED", amountCents, currency };
    if (eventType === "checkout.session.completed") {
      // Completed-but-unpaid (async payment method pending): no transition yet;
      // the later async_payment_succeeded webhook settles it.
      return { status: session.payment_status === "paid" ? "SUCCEEDED" : undefined, amountCents, currency };
    }
    return { amountCents, currency };
  }

  public async verifyWebhook(input: WebhookVerificationInput): Promise<WebhookVerificationResult> {
    if (!this.isConfigured()) return { valid: false, eventId: "", eventType: "not_configured" };
    const sigHeader = input.headers["stripe-signature"];
    const signature = Array.isArray(sigHeader) ? sigHeader[0] : sigHeader;
    if (!signature) {
      return { valid: false, eventId: "", eventType: "missing_signature", verifySignValid: false };
    }

    let event: Stripe.Event;
    try {
      event = this.getClient().webhooks.constructEvent(input.rawBody, signature, this.webhookSecret);
    } catch {
      return { valid: false, eventId: "", eventType: "invalid_signature", verifySignValid: false };
    }

    // Sandbox guard: live-mode events never settle a test-key configuration.
    if (event.livemode && !this.allowLive) {
      return { valid: false, eventId: event.id, eventType: "live_event_rejected", verifySignValid: true };
    }

    const obj = event.data?.object as Stripe.Checkout.Session | undefined;
    if (event.type.startsWith("checkout.session.") && obj && typeof obj.id === "string") {
      const mapped = this.mapSession(obj, event.type);
      return {
        valid: true,
        eventId: event.id,
        eventType: event.type,
        providerReference: obj.id,
        status: mapped.status,
        amountCents: mapped.amountCents,
        currency: mapped.currency,
        verifySignValid: true,
      };
    }

    // Signature-valid but not a checkout-session event: acknowledge (the
    // service records it as ignored) without any payment transition.
    return { valid: true, eventId: event.id, eventType: event.type, verifySignValid: true };
  }

  public async validateTransaction(input: { valId: string; tranId: string }): Promise<WebhookVerificationResult> {
    if (!this.isConfigured()) return { valid: false, eventId: "", eventType: "not_configured", providerReference: input.tranId };
    const sessionId = (input.tranId ?? "").trim();
    if (!sessionId) return { valid: false, eventId: "", eventType: "invalid_input", providerReference: sessionId };

    let session: Stripe.Checkout.Session;
    try {
      session = await this.getClient().checkout.sessions.retrieve(sessionId);
    } catch {
      return { valid: false, eventId: sessionId, eventType: "validation_http_error", providerReference: sessionId };
    }
    if (session.livemode && !this.allowLive) {
      return { valid: false, eventId: session.id, eventType: "live_session_rejected", providerReference: session.id };
    }

    let status: "SUCCEEDED" | "FAILED" | "CANCELLED" | undefined;
    if (session.status === "complete" && session.payment_status === "paid") status = "SUCCEEDED";
    else if (session.status === "expired") status = "CANCELLED";

    const mapped = this.mapSession(session, "checkout.session.completed");
    return {
      valid: true,
      eventId: session.id,
      eventType: "checkout.session.retrieved",
      providerReference: session.id,
      status,
      amountCents: mapped.amountCents,
      currency: mapped.currency,
      verifySignValid: true,
    };
  }

  public async refund(_input: RefundInput): Promise<RefundResult> {
    if (!this.isConfigured()) {
      throw new ServiceUnavailableException("Stripe is not configured.");
    }
    // Preserve the existing manual-refund policy: refunds are executed and
    // audited off-provider by an admin (complete-manual flow). Never fake success.
    throw new ServiceUnavailableException("Stripe refunds are handled manually in this release; mark as manual review.");
  }
}
