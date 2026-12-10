import { createHash, timingSafeEqual } from "node:crypto";
import { ServiceUnavailableException } from "@nestjs/common";
import type { PaymentProvider, PaymentInitiationInput, PaymentInitiationResult, RefundInput, RefundResult, WebhookVerificationInput, WebhookVerificationResult } from "./payment-provider.interface";

export type HttpFetch = (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown>; text(): Promise<string> }>;

export function parseSslcommerzAmountToCents(amountRaw: unknown): number | undefined {
  if (typeof amountRaw === "number") {
    if (!Number.isFinite(amountRaw) || amountRaw < 0) return undefined;
    // convert via fixed decimal string to avoid float artifacts
    return parseSslcommerzAmountToCents(amountRaw.toFixed(2));
  }
  if (typeof amountRaw !== "string") return undefined;
  const s = amountRaw.trim();
  if (!/^(0|[1-9]\d*)(\.\d{1,2})?$/.test(s)) return undefined;
  const [whole, frac = ""] = s.split(".");
  if (frac.length > 2) return undefined;
  const cents = Number(whole) * 100 + Number((frac + "00").slice(0, 2));
  if (!Number.isInteger(cents) || cents < 0) return undefined;
  return cents;
}

function safeEqualHex(a: string, b: string): boolean {
  const aa = Buffer.from(a.toLowerCase(), "utf8");
  const bb = Buffer.from(b.toLowerCase(), "utf8");
  if (aa.length !== bb.length) return false;
  return timingSafeEqual(aa, bb);
}

/**
 * SSLCommerz adapter (official v4 docs: developer.sslcommerz.com / sandbox sslcommerz docs).
 * - Initiation: POST to /gwprocess/v4/api.php (sandbox or securepay live)
 * - Validation: GET /validator/api/validationserverAPI.php?val_id=...&store_id=...&store_passwd=...&format=json
 * Browser redirect is NOT authoritative. IPN/callback must be validated server-to-server.
 */
export class SslCommerzPaymentProvider implements PaymentProvider {
  public readonly name = "sslcommerz";
  private readonly storeId: string;
  private readonly storePassword: string;
  private readonly isLive: boolean;
  private readonly successUrl: string;
  private readonly failUrl: string;
  private readonly cancelUrl: string;
  private readonly ipnUrl: string;

  private readonly httpFetch: HttpFetch;

  public constructor(env: NodeJS.ProcessEnv, httpFetch?: HttpFetch) {
    this.storeId = env.SSLCOMMERZ_STORE_ID ?? "";
    this.storePassword = env.SSLCOMMERZ_STORE_PASSWORD ?? "";
    this.isLive = (env.SSLCOMMERZ_IS_LIVE ?? "false").toLowerCase() === "true";
    this.successUrl = env.SSLCOMMERZ_SUCCESS_URL ?? "";
    this.failUrl = env.SSLCOMMERZ_FAIL_URL ?? "";
    this.cancelUrl = env.SSLCOMMERZ_CANCEL_URL ?? "";
    this.ipnUrl = env.SSLCOMMERZ_IPN_URL ?? "";
    this.httpFetch = httpFetch ?? (async (url, init) => {
      const res = await fetch(url, init);
      return { ok: res.ok, status: res.status, json: () => res.json() as Promise<unknown>, text: () => res.text() };
    });
  }

  public isConfigured(): boolean {
    return Boolean(this.storeId && this.storePassword && this.successUrl && this.failUrl && this.cancelUrl);
  }

  public isTestMode(): boolean {
    // SSLCommerz sandbox is not flagged as Stripe-test; separation applies to
    // the Stripe test-mode configuration only.
    return false;
  }

  private baseUrl(): string {
    return this.isLive ? "https://securepay.sslcommerz.com" : "https://sandbox.sslcommerz.com";
  }

  public async initiatePayment(input: PaymentInitiationInput): Promise<PaymentInitiationResult> {
    if (!this.isConfigured()) {
      throw new ServiceUnavailableException("SSLCommerz is not configured. Set SSLCOMMERZ_STORE_ID, SSLCOMMERZ_STORE_PASSWORD, SSLCOMMERZ_SUCCESS_URL, SSLCOMMERZ_FAIL_URL, SSLCOMMERZ_CANCEL_URL.");
    }
    // SSLCOMMERZ expects amount as decimal(10,2) string. We store minor units and send amount as (amountCents/100) with 2 decimals.
    const amount = (input.amountCents / 100).toFixed(2);
    const tranId = input.idempotencyKey.slice(0, 30); // stable unique id <= 30 chars
    const body = new URLSearchParams({
      store_id: this.storeId,
      store_passwd: this.storePassword,
      total_amount: amount,
      currency: input.currency,
      tran_id: tranId,
      product_category: "general",
      product_name: (input.description ?? "SkillBridge payment").slice(0, 255),
      product_profile: "non-physical-goods",
      cus_name: (input.customerName ?? "Customer").slice(0, 50),
      cus_email: input.customerEmail,
      cus_add1: "N/A",
      cus_city: "Dhaka",
      cus_country: "Bangladesh",
      cus_phone: "00000000000",
      shipping_method: "NO",
      success_url: this.successUrl,
      fail_url: this.failUrl,
      cancel_url: this.cancelUrl,
      ...(this.ipnUrl ? { ipn_url: this.ipnUrl } : {}),
      value_a: input.paymentId,
      value_b: input.orderId,
    });

    const res = await this.httpFetch(`${this.baseUrl()}/gwprocess/v4/api.php`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
    });
    const raw = await res.json().catch(() => ({})) as Record<string, unknown>;
    if (!res.ok || raw["status"] !== "SUCCESS" || typeof raw["GatewayPageURL"] !== "string") {
      throw new ServiceUnavailableException("SSLCommerz could not initialize payment session.");
    }
    const sessionKey = typeof raw["sessionkey"] === "string" ? raw["sessionkey"] : undefined;
    return {
      provider: this.name,
      providerReference: tranId,
      providerSessionId: sessionKey,
      checkoutUrl: raw["GatewayPageURL"],
      raw,
    };
  }

  private verifySign(payload: Record<string, unknown>): { present: boolean; valid: boolean } {
    const verifySign = typeof payload["verify_sign"] === "string" ? payload["verify_sign"] : undefined;
    const verifyKey = typeof payload["verify_key"] === "string" ? payload["verify_key"] : undefined;
    if (!verifySign || !verifyKey) return { present: false, valid: false };
    // Official v4 docs: verify_key lists field names used to compute verify_sign. Signature is MD5 hash of
    // key=value pairs joined by '&' in verify_key order, with store_passwd=MD5(store_password) appended.
    // We reject missing/malformed/invalid signatures before accepting IPN. No alternate hash formats guessed.
    const keys = verifyKey.split(",").map((k) => k.trim()).filter(Boolean);
    if (keys.length === 0) return { present: true, valid: false };
    // basic sanity: keys must be safe identifiers and must not include store_passwd
    if (keys.some((k) => !/^[a-zA-Z0-9_]+$/.test(k) || k === "store_passwd")) return { present: true, valid: false };
    if (!/^[a-fA-F0-9]{32}$/.test(verifySign)) return { present: true, valid: false };
    const parts: string[] = [];
    for (const k of keys) {
      const v = payload[k];
      if (v === undefined || v === null) return { present: true, valid: false };
      if (typeof v !== "string" && typeof v !== "number" && typeof v !== "boolean") return { present: true, valid: false };
      parts.push(`${k}=${String(v)}`);
    }
    const storePasswdHash = createHash("md5").update(this.storePassword).digest("hex");
    parts.push(`store_passwd=${storePasswdHash}`);
    const expected = createHash("md5").update(parts.join("&")).digest("hex");
    return { present: true, valid: safeEqualHex(expected, verifySign) };
  }

  private async fetchValidation(valId: string, tranId: string, cbAmountCents?: number, cbCurrency?: string): Promise<WebhookVerificationResult> {
    if (!this.isConfigured()) return { valid: false, eventId: valId, eventType: "not_configured", providerReference: tranId };
    const url = new URL(`${this.baseUrl()}/validator/api/validationserverAPI.php`);
    url.searchParams.set("val_id", valId);
    url.searchParams.set("store_id", this.storeId);
    url.searchParams.set("store_passwd", this.storePassword);
    url.searchParams.set("format", "json");

    let res: { ok: boolean; status: number; json(): Promise<unknown> };
    try {
      res = await this.httpFetch(url.toString(), { method: "GET" });
    } catch {
      return { valid: false, eventId: valId, eventType: "validation_http_error", providerReference: tranId };
    }
    if (!res.ok) {
      return { valid: false, eventId: valId, eventType: "validation_http_error", providerReference: tranId };
    }
    let v: Record<string, unknown>;
    try {
      v = (await res.json()) as Record<string, unknown>;
    } catch {
      return { valid: false, eventId: valId, eventType: "validation_invalid_json", providerReference: tranId };
    }

    const vStatus = typeof v["status"] === "string" ? v["status"].toUpperCase() : "";
    const vTranId = typeof v["tran_id"] === "string" ? v["tran_id"] : "";
    const vValId = typeof v["val_id"] === "string" ? v["val_id"] : "";
    const amountRaw = v["amount"] ?? v["currency_amount"];
    const amountCents = parseSslcommerzAmountToCents(amountRaw);
    const currency = typeof v["currency"] === "string" ? v["currency"] : (typeof v["currency_type"] === "string" ? v["currency_type"] : undefined);
    const riskLevel = v["risk_level"] === undefined || v["risk_level"] === null ? undefined : String(v["risk_level"]);
    const riskTitle = typeof v["risk_title"] === "string" ? v["risk_title"] : undefined;

    const valid = (vStatus === "VALID" || vStatus === "VALIDATED")
      && vTranId === tranId
      && vValId === valId
      && typeof amountCents === "number"
      && typeof currency === "string"
      && currency.length > 0
      && (cbAmountCents === undefined || cbAmountCents === amountCents)
      && (cbCurrency === undefined || cbCurrency === currency);
    const mappedStatus = valid ? "SUCCEEDED" : (vStatus === "FAILED") ? "FAILED" : (vStatus === "CANCELLED") ? "CANCELLED" : undefined;

    return {
      valid,
      eventId: vValId || valId,
      eventType: vStatus || "unknown",
      providerReference: vTranId || tranId,
      status: mappedStatus,
      amountCents,
      currency,
      riskLevel,
      riskTitle,
      verifySignValid: true,
    };
  }

  public async verifyWebhook(input: WebhookVerificationInput): Promise<WebhookVerificationResult> {
    const body = (input.payload ?? {}) as Record<string, unknown>;
    const valId = typeof body["val_id"] === "string" ? body["val_id"] : "";
    const tranId = typeof body["tran_id"] === "string" ? body["tran_id"] : "";
    const status = typeof body["status"] === "string" ? body["status"].toUpperCase() : "";
    if (!valId || !tranId) return { valid: false, eventId: "", eventType: status || "unknown" };
    if (!this.isConfigured()) return { valid: false, eventId: "", eventType: status || "unknown" };

    // IPN integrity: require both verify_sign and verify_key and reject invalid/malformed signatures before acceptance.
    const signResult = this.verifySign(body);
    if (!signResult.present || !signResult.valid) {
      return { valid: false, eventId: valId, eventType: status || "unknown", providerReference: tranId, verifySignValid: false };
    }

    // Signed IPN store_id must exactly match configured merchant identity.
    const storeId = typeof body["store_id"] === "string" ? body["store_id"] : "";
    if (!storeId || storeId !== this.storeId) {
      return { valid: false, eventId: valId, eventType: status || "unknown", providerReference: tranId, verifySignValid: false };
    }

    // Server-to-server validation is mandatory after signature verification.
    const cbAmountCents = parseSslcommerzAmountToCents(body["amount"] ?? body["currency_amount"]);
    const cbCurrency = typeof body["currency"] === "string" ? body["currency"] : (typeof body["currency_type"] === "string" ? body["currency_type"] : undefined);
    return this.fetchValidation(valId, tranId, cbAmountCents, cbCurrency);
  }

  public async validateTransaction(input: { valId: string; tranId: string }): Promise<WebhookVerificationResult> {
    const valId = input.valId?.trim() ?? "";
    const tranId = input.tranId?.trim() ?? "";
    if (!valId || !tranId) return { valid: false, eventId: "", eventType: "invalid_input", providerReference: tranId };
    return this.fetchValidation(valId, tranId);
  }

  public async refund(_input: RefundInput): Promise<RefundResult> {
    if (!this.isConfigured()) {
      throw new ServiceUnavailableException("SSLCommerz is not configured.");
    }
    // Real refund requires verified merchant refund API access/credentials and official refund endpoint contract.
    // Do not fake success.
    throw new ServiceUnavailableException("SSLCommerz refund is not enabled. Refunds require verified merchant refund API access; mark as manual review.");
  }
}
