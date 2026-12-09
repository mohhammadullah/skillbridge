import { strict as assert } from "node:assert";
import test from "node:test";
import { BadRequestException, ServiceUnavailableException } from "@nestjs/common";
import { APPROVED_PLATFORM_FEE_BPS, PAYMENT_EXPIRY_MS, SUPPORTED_PAYMENT_CURRENCY, assertBdtCurrency, calculatePlatformFee, getPlatformFeeBps, isPaymentExpired } from "./payments.service";

void test("calculatePlatformFee uses integer arithmetic and rounds half up", () => {
  assert.deepEqual(calculatePlatformFee(10000, 1000), { grossAmountCents: 10000, platformFeeCents: 1000, netAmountCents: 9000, platformFeeBps: 1000 });
  assert.deepEqual(calculatePlatformFee(101, 1000), { grossAmountCents: 101, platformFeeCents: 10, netAmountCents: 91, platformFeeBps: 1000 });
  assert.deepEqual(calculatePlatformFee(1, 1), { grossAmountCents: 1, platformFeeCents: 0, netAmountCents: 1, platformFeeBps: 1 });
  assert.deepEqual(calculatePlatformFee(5000, 0), { grossAmountCents: 5000, platformFeeCents: 0, netAmountCents: 5000, platformFeeBps: 0 });
});

void test("calculatePlatformFee rejects invalid amounts/config", () => {
  assert.throws(() => calculatePlatformFee(0, 100), BadRequestException);
  assert.throws(() => calculatePlatformFee(-1, 100), BadRequestException);
  assert.throws(() => calculatePlatformFee(100, -1), BadRequestException);
  assert.throws(() => calculatePlatformFee(100, 10001), BadRequestException);
  assert.throws(() => calculatePlatformFee(10.5 as unknown as number, 100), BadRequestException);
});

void test("approved 2% (200 BPS) payee fee: exact values and half-up rounding", () => {
  assert.equal(APPROVED_PLATFORM_FEE_BPS, 200);
  // Customer-facing gross is unchanged; fee is deducted from the payee's gross only.
  assert.deepEqual(calculatePlatformFee(10000, 200), { grossAmountCents: 10000, platformFeeCents: 200, netAmountCents: 9800, platformFeeBps: 200 });
  assert.deepEqual(calculatePlatformFee(5000, 200), { grossAmountCents: 5000, platformFeeCents: 100, netAmountCents: 4900, platformFeeBps: 200 });
  // Small-amount rounding (half-up to integer minor units).
  assert.deepEqual(calculatePlatformFee(1, 200), { grossAmountCents: 1, platformFeeCents: 0, netAmountCents: 1, platformFeeBps: 200 });
  assert.deepEqual(calculatePlatformFee(24, 200), { grossAmountCents: 24, platformFeeCents: 0, netAmountCents: 24, platformFeeBps: 200 });
  assert.deepEqual(calculatePlatformFee(25, 200), { grossAmountCents: 25, platformFeeCents: 1, netAmountCents: 24, platformFeeBps: 200 });
  assert.deepEqual(calculatePlatformFee(75, 200), { grossAmountCents: 75, platformFeeCents: 2, netAmountCents: 73, platformFeeBps: 200 });
  // Large amount stays integer-exact.
  assert.deepEqual(calculatePlatformFee(99999999, 200), { grossAmountCents: 99999999, platformFeeCents: 2000000, netAmountCents: 97999999, platformFeeBps: 200 });
  // Boundary: 100% fee nets zero, never negative.
  assert.deepEqual(calculatePlatformFee(100, 10000), { grossAmountCents: 100, platformFeeCents: 100, netAmountCents: 0, platformFeeBps: 10000 });
});

void test("getPlatformFeeBps: approved 200 default, strict env override, no silent zero fallback", () => {
  const saved = process.env.PLATFORM_FEE_BPS;
  try {
    delete process.env.PLATFORM_FEE_BPS;
    assert.equal(getPlatformFeeBps(), 200);
    process.env.PLATFORM_FEE_BPS = "50";
    assert.equal(getPlatformFeeBps(), 50);
    process.env.PLATFORM_FEE_BPS = "0"; // explicit zero override only
    assert.equal(getPlatformFeeBps(), 0);
    for (const bad of ["abc", "-1", "10001", "2.5", ""]) {
      process.env.PLATFORM_FEE_BPS = bad;
      assert.throws(() => getPlatformFeeBps(), ServiceUnavailableException);
    }
  } finally {
    if (saved === undefined) delete process.env.PLATFORM_FEE_BPS;
    else process.env.PLATFORM_FEE_BPS = saved;
  }
});

void test("P-07 expiry boundary: before 30m eligible, at/after 30m expired (absolute ms)", () => {
  assert.equal(PAYMENT_EXPIRY_MS, 30 * 60 * 1000);
  const created = new Date("2026-03-08T04:30:00.000Z"); // DST-transition date in some zones; ms arithmetic is DST-independent
  assert.equal(isPaymentExpired(created, new Date(created.getTime() + PAYMENT_EXPIRY_MS - 1)), false);
  assert.equal(isPaymentExpired(created, new Date(created.getTime() + PAYMENT_EXPIRY_MS)), true);
  assert.equal(isPaymentExpired(created, new Date(created.getTime() + PAYMENT_EXPIRY_MS + 1)), true);
  assert.equal(isPaymentExpired(created, created), false);
});

void test("P-10 BDT-only: assertBdtCurrency accepts BDT (any case/whitespace) and rejects everything else", () => {
  assert.equal(SUPPORTED_PAYMENT_CURRENCY, "BDT");
  assert.doesNotThrow(() => assertBdtCurrency("BDT"));
  assert.doesNotThrow(() => assertBdtCurrency("bdt"));
  assert.doesNotThrow(() => assertBdtCurrency(" BDT "));
  for (const bad of ["USD", "EUR", "", "USDB", "BDT1"]) {
    assert.throws(() => assertBdtCurrency(bad), BadRequestException);
  }
});
