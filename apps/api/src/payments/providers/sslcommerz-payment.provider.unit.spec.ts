import { strict as assert } from "node:assert";
import test from "node:test";
import { createHmac } from "node:crypto";
import { SslCommerzPaymentProvider } from "./sslcommerz-payment.provider";

void test("verifyWebhook rejects missing signature/secret and accepts valid HMAC", async () => {
  const provider = new SslCommerzPaymentProvider({ SSLCOMMERZ_STORE_ID: "id", SSLCOMMERZ_STORE_PASSWORD: "pw", SSLCOMMERZ_WEBHOOK_SECRET: "secret" });
  const payload = { tran_id: "t1", status: "VALID", amount_cents: 1000, currency: "BDT" };
  const rawBody = JSON.stringify(payload);
  const good = createHmac("sha256", "secret").update(rawBody).digest("hex");

  const missing = await provider.verifyWebhook({ rawBody, headers: {}, payload });
  assert.equal(missing.valid, false);

  const bad = await provider.verifyWebhook({ rawBody, headers: { "x-sslcommerz-signature": "bad" }, payload });
  assert.equal(bad.valid, false);

  const ok = await provider.verifyWebhook({ rawBody, headers: { "x-sslcommerz-signature": good }, payload });
  assert.equal(ok.valid, true);
  assert.equal(ok.eventId, "t1");
  assert.equal(ok.status, "SUCCEEDED");

  // modified payload but old signature
  const modified = await provider.verifyWebhook({ rawBody: JSON.stringify({ ...payload, amount_cents: 9999 }), headers: { "x-sslcommerz-signature": good }, payload: { ...payload, amount_cents: 9999 } });
  assert.equal(modified.valid, false);
});
