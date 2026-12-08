import { strict as assert } from "node:assert";
import test from "node:test";
import { createHash } from "node:crypto";
import { SslCommerzPaymentProvider, parseSslcommerzAmountToCents } from "./sslcommerz-payment.provider";

const baseEnv: NodeJS.ProcessEnv = {
  SSLCOMMERZ_STORE_ID: "store1",
  SSLCOMMERZ_STORE_PASSWORD: "secretpw",
  SSLCOMMERZ_IS_LIVE: "false",
  SSLCOMMERZ_SUCCESS_URL: "https://example.com/success",
  SSLCOMMERZ_FAIL_URL: "https://example.com/fail",
  SSLCOMMERZ_CANCEL_URL: "https://example.com/cancel",
};

function makeSignedPayload(fields: Record<string, string>, storePassword: string, verifyKeyOrder?: string[]): Record<string, string> {
  const keys = verifyKeyOrder ?? Object.keys(fields);
  const parts = keys.map((k) => `${k}=${fields[k]}`);
  parts.push(`store_passwd=${createHash("md5").update(storePassword).digest("hex")}`);
  const verify_sign = createHash("md5").update(parts.join("&")).digest("hex");
  return { ...fields, verify_key: keys.join(","), verify_sign };
}

const signedFields = (overrides: Record<string, string> = {}) => ({
  val_id: "val123",
  tran_id: "tran123",
  status: "VALID",
  amount: "100.00",
  currency: "BDT",
  store_id: baseEnv.SSLCOMMERZ_STORE_ID ?? "",
  ...overrides,
});

function mockFetch(response: { ok?: boolean; status?: number; body?: unknown; throw?: boolean }) {
  return async () => {
    if (response.throw) throw new Error("network timeout");
    return {
      ok: response.ok ?? true,
      status: response.status ?? 200,
      json: async () => {
        if (response.body === "INVALID_JSON") throw new SyntaxError("Unexpected token");
        return response.body as unknown;
      },
      text: async () => JSON.stringify(response.body ?? {}),
    };
  };
}

void test("verifyWebhook rejects missing val_id/tran_id and rejects when not configured", async () => {
  const provider = new SslCommerzPaymentProvider(baseEnv, mockFetch({ body: {} }));
  const missing = await provider.verifyWebhook({ rawBody: "{}", headers: {}, payload: { status: "VALID" } });
  assert.equal(missing.valid, false);
  const unconfigured = new SslCommerzPaymentProvider({}, mockFetch({ body: {} }));
  const res = await unconfigured.verifyWebhook({ rawBody: "{}", headers: {}, payload: { val_id: "v1", tran_id: "t1", status: "VALID" } });
  assert.equal(res.valid, false);
});

void test("isConfigured requires store credentials and callback URLs", () => {
  const noUrls = new SslCommerzPaymentProvider({ SSLCOMMERZ_STORE_ID: "id", SSLCOMMERZ_STORE_PASSWORD: "pw" });
  assert.equal(noUrls.isConfigured(), false);
  const ok = new SslCommerzPaymentProvider(baseEnv);
  assert.equal(ok.isConfigured(), true);
});

void test("IPN rejects missing verify_sign/verify_key", async () => {
  const provider = new SslCommerzPaymentProvider(baseEnv, mockFetch({ body: {} }));
  const res = await provider.verifyWebhook({ rawBody: "{}", headers: {}, payload: { val_id: "v1", tran_id: "t1", status: "VALID", amount: "100.00", currency: "BDT" } });
  assert.equal(res.valid, false);
  assert.equal(res.verifySignValid, false);
});

void test("IPN rejects malformed verify_key and incorrect hash", async () => {
  const provider = new SslCommerzPaymentProvider(baseEnv, mockFetch({ body: {} }));
  const badKey = { ...signedFields({ val_id: "v1", tran_id: "t1" }), verify_key: "amount,bad-key!", verify_sign: "a".repeat(32) };
  const r1 = await provider.verifyWebhook({ rawBody: "{}", headers: {}, payload: badKey });
  assert.equal(r1.valid, false);
  const badHash = makeSignedPayload(signedFields({ val_id: "v1", tran_id: "t1" }), baseEnv.SSLCOMMERZ_STORE_PASSWORD ?? "");
  badHash.verify_sign = "0".repeat(32);
  const r2 = await provider.verifyWebhook({ rawBody: "{}", headers: {}, payload: badHash });
  assert.equal(r2.valid, false);
  assert.equal(r2.verifySignValid, false);
});

void test("IPN rejects reordered/tampered verify_key order when signature no longer matches", async () => {
  const provider = new SslCommerzPaymentProvider(baseEnv, mockFetch({ body: {} }));
  const fields = signedFields({ val_id: "v1", tran_id: "t1" });
  const order = ["val_id", "tran_id", "status", "amount", "currency", "store_id"];
  const signed = makeSignedPayload(fields, baseEnv.SSLCOMMERZ_STORE_PASSWORD ?? "", order);
  signed.verify_key = "store_id,currency,amount,status,tran_id,val_id";
  const res = await provider.verifyWebhook({ rawBody: "{}", headers: {}, payload: signed });
  assert.equal(res.valid, false);
});

void test("valid signature + VALID validation response succeeds (mocked) with matching store_id", async () => {
  const signed = makeSignedPayload(signedFields(), baseEnv.SSLCOMMERZ_STORE_PASSWORD ?? "");
  const provider = new SslCommerzPaymentProvider(baseEnv, mockFetch({ body: { status: "VALID", val_id: "val123", tran_id: "tran123", amount: "100.00", currency: "BDT", risk_level: "0" } }));
  const res = await provider.verifyWebhook({ rawBody: JSON.stringify(signed), headers: {}, payload: signed });
  assert.equal(res.valid, true);
  assert.equal(res.verifySignValid, true);
  assert.equal(res.status, "SUCCEEDED");
  assert.equal(res.amountCents, 10000);
  assert.equal(res.currency, "BDT");
});

void test("IPN rejects missing or wrong store_id even with valid signature", async () => {
  const missing = makeSignedPayload(signedFields({ store_id: "" }), baseEnv.SSLCOMMERZ_STORE_PASSWORD ?? "");
  const wrong = makeSignedPayload(signedFields({ store_id: "other-store" }), baseEnv.SSLCOMMERZ_STORE_PASSWORD ?? "");
  const provider = new SslCommerzPaymentProvider(baseEnv, mockFetch({ body: { status: "VALID", val_id: "val123", tran_id: "tran123", amount: "100.00", currency: "BDT" } }));
  const rMissing = await provider.verifyWebhook({ rawBody: JSON.stringify(missing), headers: {}, payload: missing });
  assert.equal(rMissing.valid, false);
  const rWrong = await provider.verifyWebhook({ rawBody: JSON.stringify(wrong), headers: {}, payload: wrong });
  assert.equal(rWrong.valid, false);
});

void test("validation API failure modes do not produce valid success", async () => {
  const signed = makeSignedPayload(signedFields(), baseEnv.SSLCOMMERZ_STORE_PASSWORD ?? "");
  const cases = [
    { body: { status: "FAILED", val_id: "val123", tran_id: "tran123", amount: "100.00", currency: "BDT" } },
    { body: { status: "INVALID_TRANSACTION", val_id: "val123", tran_id: "tran123", amount: "100.00", currency: "BDT" } },
    { body: "INVALID_JSON" },
    { ok: false, status: 500, body: {} },
    { throw: true },
  ];
  for (const c of cases) {
    const provider = new SslCommerzPaymentProvider(baseEnv, mockFetch(c));
    const res = await provider.verifyWebhook({ rawBody: JSON.stringify(signed), headers: {}, payload: signed });
    assert.equal(res.valid, false);
  }
});

void test("rejects wrong amount/currency/tran_id/val_id from validation response (mocked)", async () => {
  const signed = makeSignedPayload(signedFields(), baseEnv.SSLCOMMERZ_STORE_PASSWORD ?? "");
  const base = { status: "VALID", val_id: "val123", tran_id: "tran123", amount: "100.00", currency: "BDT", risk_level: "0" };
  for (const mutation of [{ amount: "99.99" }, { currency: "USD" }, { tran_id: "other" }, { val_id: "other" }]) {
    const provider = new SslCommerzPaymentProvider(baseEnv, mockFetch({ body: { ...base, ...mutation } }));
    const res = await provider.verifyWebhook({ rawBody: JSON.stringify(signed), headers: {}, payload: signed });
    assert.equal(res.valid, false);
  }
});

void test("parseSslcommerzAmountToCents is exact and rejects malformed values", () => {
  assert.equal(parseSslcommerzAmountToCents("100.00"), 10000);
  assert.equal(parseSslcommerzAmountToCents("0.50"), 50);
  assert.equal(parseSslcommerzAmountToCents("10"), 1000);
  assert.equal(parseSslcommerzAmountToCents(undefined), undefined);
  assert.equal(parseSslcommerzAmountToCents(""), undefined);
  assert.equal(parseSslcommerzAmountToCents("-1.00"), undefined);
  assert.equal(parseSslcommerzAmountToCents("1.234"), undefined);
  assert.equal(parseSslcommerzAmountToCents("abc"), undefined);
  assert.equal(parseSslcommerzAmountToCents("1e3"), undefined);
});
