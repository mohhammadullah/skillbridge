import { strict as assert } from "node:assert";
import test from "node:test";
import { BadRequestException } from "@nestjs/common";
import { calculatePlatformFee } from "./payments.service";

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
