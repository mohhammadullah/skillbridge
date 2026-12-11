import { strict as assert } from "node:assert";
import test from "node:test";
import { ConflictException } from "@nestjs/common";
import { LocalBusinessInquiryStatus } from "@skillbridge/prisma";
import { assertInquiryTransition } from "./local-marketplace.service";

test("inquiry transitions: open work items can be responded, closed or marked spam", () => {
  assert.doesNotThrow(() => assertInquiryTransition(LocalBusinessInquiryStatus.OPEN, LocalBusinessInquiryStatus.RESPONDED));
  assert.doesNotThrow(() => assertInquiryTransition(LocalBusinessInquiryStatus.OPEN, LocalBusinessInquiryStatus.CLOSED));
  assert.doesNotThrow(() => assertInquiryTransition(LocalBusinessInquiryStatus.OPEN, LocalBusinessInquiryStatus.SPAM));
  assert.doesNotThrow(() => assertInquiryTransition(LocalBusinessInquiryStatus.RESPONDED, LocalBusinessInquiryStatus.CLOSED));
  assert.doesNotThrow(() => assertInquiryTransition(LocalBusinessInquiryStatus.RESPONDED, LocalBusinessInquiryStatus.OPEN));
  assert.doesNotThrow(() => assertInquiryTransition(LocalBusinessInquiryStatus.CLOSED, LocalBusinessInquiryStatus.OPEN));
});

test("inquiry transitions: spam is terminal and closed cannot jump to responded", () => {
  assert.throws(() => assertInquiryTransition(LocalBusinessInquiryStatus.SPAM, LocalBusinessInquiryStatus.OPEN), ConflictException);
  assert.throws(() => assertInquiryTransition(LocalBusinessInquiryStatus.SPAM, LocalBusinessInquiryStatus.RESPONDED), ConflictException);
  assert.throws(() => assertInquiryTransition(LocalBusinessInquiryStatus.CLOSED, LocalBusinessInquiryStatus.RESPONDED), ConflictException);
  assert.throws(() => assertInquiryTransition(LocalBusinessInquiryStatus.CLOSED, LocalBusinessInquiryStatus.SPAM), ConflictException);
});

test("inquiry transitions: same-status note updates always allowed", () => {
  for (const s of Object.values(LocalBusinessInquiryStatus)) {
    assert.doesNotThrow(() => assertInquiryTransition(s, s));
  }
});
