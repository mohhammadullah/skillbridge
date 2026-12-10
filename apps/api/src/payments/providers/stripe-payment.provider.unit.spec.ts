import { strict as assert } from "node:assert";
import test from "node:test";
import { createHmac } from "node:crypto";
import Stripe from "stripe";
import { StripePaymentProvider, type StripeCheckoutClientLike } from "./stripe-payment.provider";

const baseEnv: NodeJS.ProcessEnv = {
  STRIPE_SECRET_KEY: "sk_test_fake",
  STRIPE_WEBHOOK_SECRET: "whsec_testsecret",
  STRIPE_SUCCESS_URL: "https://example.com/success",
  STRIPE_CANCEL_URL: "https://example.com/cancel",
};

type AnySession = Record<string, unknown>;

function signPayload(payload: string, secret: string, timestamp = Math.floor(Date.now() / 1000)): string {
  const signed = createHmac("sha256", secret).update(`${timestamp}.${payload}`).digest("hex");
  return `t=${timestamp},v1=${signed}`;
}

function sessionEventJson(overrides: Record<string, unknown> = {}, sessionOverrides: AnySession = {}): string {
  return JSON.stringify({
    id: "evt_test_1",
    type: "checkout.session.completed",
    livemode: false,
    data: {
      object: {
        id: "cs_test_123",
        object: "checkout.session",
        status: "complete",
        payment_status: "paid",
        amount_total: 125000,
        currency: "bdt",
        client_reference_id: "pay-1",
        ...sessionOverrides,
      },
    },
    ...overrides,
  });
}

function fakeClient(behavior: {
  createResult?: AnySession;
  retrieveResult?: AnySession;
  retrieveThrows?: boolean;
  constructEvent?: (payload: string | Buffer, sig: string, secret: string) => unknown;
} = {}) {
  const captured: { createParams?: Record<string, unknown>; createOptions?: Record<string, unknown>; retrieveIds: string[] } = { retrieveIds: [] };
  const client: StripeCheckoutClientLike = {
    checkout: {
      sessions: {
        create: async (params, options) => {
          captured.createParams = params as unknown as Record<string, unknown>;
          captured.createOptions = (options ?? {}) as Record<string, unknown>;
          return (behavior.createResult ?? { id: "cs_test_123", url: "https://checkout.stripe.com/pay", status: "open", payment_status: "unpaid", amount_total: 125000, currency: "bdt" }) as unknown as Stripe.Checkout.Session;
        },
        retrieve: async (id) => {
          captured.retrieveIds.push(id);
          if (behavior.retrieveThrows) throw new Error("stripe down");
          return (behavior.retrieveResult ?? { id: "cs_test_123", status: "complete", payment_status: "paid", amount_total: 125000, currency: "bdt", livemode: false }) as unknown as Stripe.Checkout.Session;
        },
      },
    },
    webhooks: {
      constructEvent: (payload, sig, secret) => {
        if (behavior.constructEvent) return behavior.constructEvent(payload, sig, secret) as Stripe.Event;
        return JSON.parse(Buffer.isBuffer(payload) ? payload.toString("utf8") : payload) as Stripe.Event;
      },
    },
  };
  return { client, captured };
}

void test("isConfigured requires test credentials and URLs; live key blocked unless explicitly allowed", () => {
  assert.equal(new StripePaymentProvider(baseEnv).isConfigured(), true);
  assert.equal(new StripePaymentProvider({}).isConfigured(), false);
  assert.equal(new StripePaymentProvider({ ...baseEnv, STRIPE_WEBHOOK_SECRET: "" }).isConfigured(), false);
  assert.equal(new StripePaymentProvider({ ...baseEnv, STRIPE_SECRET_KEY: "sk_live_fake" }).isConfigured(), false);
  assert.equal(new StripePaymentProvider({ ...baseEnv, STRIPE_SECRET_KEY: "sk_live_fake", STRIPE_ALLOW_LIVE: "true" }).isConfigured(), true);
  assert.equal(new StripePaymentProvider(baseEnv).isTestMode(), true, "sk_test_ key is test mode");
  assert.equal(new StripePaymentProvider({ ...baseEnv, STRIPE_SECRET_KEY: "sk_live_fake", STRIPE_ALLOW_LIVE: "true" }).isTestMode(), false, "sk_live_ key is never test mode");
  assert.equal(new StripePaymentProvider({}).isTestMode(), false);
});

void test("initiatePayment creates BDT Checkout Session with server-derived amount and idempotency key", async () => {
  const { client, captured } = fakeClient();
  const provider = new StripePaymentProvider(baseEnv, client);
  const res = await provider.initiatePayment({
    paymentId: "pay-1",
    orderId: "order-1",
    amountCents: 125000,
    currency: "BDT",
    description: "Payment for order",
    customerEmail: "customer@example.com",
    customerName: "Customer",
    idempotencyKey: "idem-abc",
  });
  assert.equal(res.provider, "stripe");
  assert.equal(res.providerReference, "cs_test_123");
  assert.equal(res.checkoutUrl, "https://checkout.stripe.com/pay");
  const params = captured.createParams as { mode?: string; client_reference_id?: string; metadata?: Record<string, string>; expires_at?: number; line_items?: Array<{ price_data?: { currency?: string; unit_amount?: number } }> };
  assert.equal(params.mode, "payment");
  assert.equal(params.client_reference_id, "pay-1");
  assert.deepEqual(params.metadata, { paymentId: "pay-1", orderId: "order-1" });
  assert.equal(params.line_items?.[0]?.price_data?.currency, "bdt");
  assert.equal(params.line_items?.[0]?.price_data?.unit_amount, 125000);
  assert.ok(typeof params.expires_at === "number" && params.expires_at > Math.floor(Date.now() / 1000) + 29 * 60, "expires_at must be >30min out");
  assert.equal(captured.createOptions?.["idempotencyKey"], "idem-abc");
});

void test("initiatePayment rejects non-BDT and unconfigured providers", async () => {
  const { client } = fakeClient();
  const provider = new StripePaymentProvider(baseEnv, client);
  await assert.rejects(
    provider.initiatePayment({ paymentId: "p", orderId: "o", amountCents: 100, currency: "USD", description: "x", customerEmail: "a@b.co", customerName: null, idempotencyKey: "k" }),
    /Only BDT payments are supported/,
  );
  const unconfigured = new StripePaymentProvider({}, client);
  await assert.rejects(
    unconfigured.initiatePayment({ paymentId: "p", orderId: "o", amountCents: 100, currency: "BDT", description: "x", customerEmail: "a@b.co", customerName: null, idempotencyKey: "k" }),
    /not configured/,
  );
});

void test("verifyWebhook accepts a genuinely signed checkout.session.completed via the real SDK", async () => {
  const realStripe = new Stripe("sk_test_fake") as unknown as StripeCheckoutClientLike;
  const provider = new StripePaymentProvider(baseEnv, realStripe);
  const payload = sessionEventJson();
  const header = signPayload(payload, "whsec_testsecret");
  const res = await provider.verifyWebhook({ rawBody: payload, headers: { "stripe-signature": header }, payload: JSON.parse(payload) });
  assert.equal(res.valid, true);
  assert.equal(res.status, "SUCCEEDED");
  assert.equal(res.providerReference, "cs_test_123");
  assert.equal(res.eventId, "evt_test_1");
  assert.equal(res.amountCents, 125000);
  assert.equal(res.currency, "BDT");
  assert.equal(res.verifySignValid, true);
});

void test("verifyWebhook rejects tampered payloads and missing signatures", async () => {
  const realStripe = new Stripe("sk_test_fake") as unknown as StripeCheckoutClientLike;
  const provider = new StripePaymentProvider(baseEnv, realStripe);
  const payload = sessionEventJson();
  const header = signPayload(payload, "whsec_testsecret");
  const tampered = await provider.verifyWebhook({ rawBody: payload.replace("125000", "999"), headers: { "stripe-signature": header }, payload: {} });
  assert.equal(tampered.valid, false);
  const missing = await provider.verifyWebhook({ rawBody: payload, headers: {}, payload: {} });
  assert.equal(missing.valid, false);
});

void test("verifyWebhook maps expired/async-failed/unpaid events and acknowledges non-session events", async () => {
  const { client } = fakeClient();
  const provider = new StripePaymentProvider(baseEnv, client);
  const verify = (json: string) => provider.verifyWebhook({ rawBody: json, headers: { "stripe-signature": "t=1,v1=fake" }, payload: JSON.parse(json) });

  const expired = await verify(sessionEventJson({ id: "evt_exp", type: "checkout.session.expired" }, { status: "expired", payment_status: "unpaid" }));
  assert.equal(expired.valid, true);
  assert.equal(expired.status, "CANCELLED");

  const asyncFailed = await verify(sessionEventJson({ id: "evt_af", type: "checkout.session.async_payment_failed" }, { payment_status: "unpaid" }));
  assert.equal(asyncFailed.status, "FAILED");

  const unpaid = await verify(sessionEventJson({ id: "evt_unpaid" }, { payment_status: "unpaid" }));
  assert.equal(unpaid.valid, true);
  assert.equal(unpaid.status, undefined);

  const other = await verify(JSON.stringify({ id: "evt_pi", type: "payment_intent.succeeded", livemode: false, data: { object: { id: "pi_123" } } }));
  assert.equal(other.valid, true);
  assert.equal(other.status, undefined);
  assert.equal(other.providerReference, undefined);
});

void test("verifyWebhook rejects live-mode events on a test configuration", async () => {
  const { client } = fakeClient();
  const provider = new StripePaymentProvider(baseEnv, client);
  const json = sessionEventJson({ livemode: true });
  const res = await provider.verifyWebhook({ rawBody: json, headers: { "stripe-signature": "t=1,v1=fake" }, payload: JSON.parse(json) });
  assert.equal(res.valid, false);
  assert.equal(res.eventType, "live_event_rejected");
});

void test("validateTransaction maps retrieved sessions and fails closed on errors", async () => {
  const ok = fakeClient();
  const provider = new StripePaymentProvider(baseEnv, ok.client);
  const res = await provider.validateTransaction({ valId: "", tranId: "cs_test_123" });
  assert.equal(res.valid, true);
  assert.equal(res.status, "SUCCEEDED");
  assert.equal(res.amountCents, 125000);
  assert.equal(res.currency, "BDT");
  assert.deepEqual(ok.captured.retrieveIds, ["cs_test_123"]);

  const down = fakeClient({ retrieveThrows: true });
  const bad = await new StripePaymentProvider(baseEnv, down.client).validateTransaction({ valId: "", tranId: "cs_x" });
  assert.equal(bad.valid, false);
});

void test("refund stays manual (throws) to preserve existing refund policy", async () => {
  const { client } = fakeClient();
  const provider = new StripePaymentProvider(baseEnv, client);
  await assert.rejects(
    provider.refund({ paymentProviderReference: "cs_test_123", amountCents: 100, currency: "BDT", idempotencyKey: "k" }),
    /handled manually/,
  );
});
