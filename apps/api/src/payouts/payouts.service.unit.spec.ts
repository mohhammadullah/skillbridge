import { strict as assert } from "node:assert";
import test from "node:test";
import { EARNING_HOLD_MS, MINIMUM_PAYOUT_CENTS_BDT, earningReleaseAt, isEarningReleased, proratedFreezePortion } from "./payouts.service";

void test("seven-day hold: release timestamp is completion + exactly 7 calendar days in absolute ms", () => {
  assert.equal(EARNING_HOLD_MS, 7 * 24 * 60 * 60 * 1000);
  const completion = new Date("2026-03-01T10:00:00.000Z"); // spans a DST transition in some zones; ms arithmetic is DST-independent
  const release = earningReleaseAt(completion);
  assert.ok(release);
  assert.equal(release.getTime() - completion.getTime(), 604800000);
  assert.equal(earningReleaseAt(null), null);
});

void test("P-06 minimum payout constant is BDT 500 in minor units", () => {
  assert.equal(MINIMUM_PAYOUT_CENTS_BDT, 50000);
});

void test("chargeback/refund freeze portion prorates to net and caps at net", () => {
  assert.equal(proratedFreezePortion(40000, 100000, 98000), 39200);
  assert.equal(proratedFreezePortion(100000, 100000, 98000), 98000);
  assert.equal(proratedFreezePortion(250000, 100000, 98000), 98000); // capped, never exceeds net
  assert.equal(proratedFreezePortion(0, 100000, 98000), 0);
  assert.equal(proratedFreezePortion(-5, 100000, 98000), 0);
  assert.equal(proratedFreezePortion(1000, 0, 98000), 98000); // defensive: unknown gross freezes full net
});

void test("hold boundary: 1ms before release unavailable, exactly at release available, after available", () => {
  const completion = new Date("2026-01-01T00:00:00.000Z");
  const release = earningReleaseAt(completion)!;
  assert.equal(isEarningReleased(completion, new Date(release.getTime() - 1)), false);
  assert.equal(isEarningReleased(completion, release), true);
  assert.equal(isEarningReleased(completion, new Date(release.getTime() + 1)), true);
  // No authoritative completion timestamp -> never released by time alone.
  assert.equal(isEarningReleased(null, new Date("2030-01-01T00:00:00.000Z")), false);
  // Default-now behavior: recent completion held, old completion released.
  assert.equal(isEarningReleased(new Date()), false);
  assert.equal(isEarningReleased(new Date(Date.now() - 8 * 86400000)), true);
});
