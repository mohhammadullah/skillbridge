import { strict as assert } from "node:assert";
import test from "node:test";
import { HttpException } from "@nestjs/common";
import { AuthAttemptLimiter, normalizeClientIp, readAuthRateLimitConfig } from "./auth-rate-limit";

function limiter(overrides: Partial<{ loginMaxFailures: number; registerIpLimit: number }> = {}): AuthAttemptLimiter {
  return new AuthAttemptLimiter({
    loginMaxFailures: overrides.loginMaxFailures ?? 3,
    loginWindowMs: 60000,
    registerIpLimit: overrides.registerIpLimit ?? 2,
    registerWindowMs: 60000,
  });
}

void test("login failures throttle per (ip,email) and success clears the counter", () => {
  const lim = limiter();
  const now = 1000000;
  lim.recordLoginFailure("1.2.3.4", "a@test.local", now);
  lim.recordLoginFailure("1.2.3.4", "a@test.local", now + 1);
  lim.recordLoginFailure("1.2.3.4", "a@test.local", now + 2);
  assert.throws(
    () => lim.assertLoginAllowed("1.2.3.4", "A@test.local", now + 3),
    (err: unknown) => err instanceof HttpException && err.getStatus() === 429,
  );
  // different email / different ip unaffected
  lim.assertLoginAllowed("1.2.3.4", "b@test.local", now + 3);
  lim.assertLoginAllowed("9.9.9.9", "a@test.local", now + 3);
  // success clears
  lim.clearLoginFailures("1.2.3.4", "a@test.local");
  lim.assertLoginAllowed("1.2.3.4", "a@test.local", now + 4);
});

void test("login window expiry prunes old failures", () => {
  const lim = limiter();
  const t0 = 1000000;
  lim.recordLoginFailure("1.2.3.4", "a@test.local", t0);
  lim.recordLoginFailure("1.2.3.4", "a@test.local", t0);
  lim.recordLoginFailure("1.2.3.4", "a@test.local", t0);
  assert.throws(() => lim.assertLoginAllowed("1.2.3.4", "a@test.local", t0 + 1000));
  lim.assertLoginAllowed("1.2.3.4", "a@test.local", t0 + 61000);
});

void test("register attempts throttle per ip", () => {
  const lim = limiter();
  const now = 2000000;
  lim.recordRegisterAttempt("5.6.7.8", now);
  lim.recordRegisterAttempt("5.6.7.8", now + 1);
  assert.throws(
    () => lim.assertRegisterAllowed("5.6.7.8", now + 2),
    (err: unknown) => err instanceof HttpException && err.getStatus() === 429,
  );
  lim.assertRegisterAllowed("5.6.7.9", now + 2);
});

void test("normalizeClientIp collapses mapped/dual-stack forms to one throttle key", () => {
  assert.equal(normalizeClientIp("::ffff:203.0.113.7"), "203.0.113.7");
  assert.equal(normalizeClientIp("203.0.113.7"), "203.0.113.7");
  assert.equal(normalizeClientIp("2001:db8:1:2:3:4:5:6"), "2001:0db8:0001:0002::/64");
  assert.equal(normalizeClientIp("2001:db8:1:2:ffff:eeee"), "2001:0db8:0001:0002::/64");
  assert.equal(normalizeClientIp("2001:DB8::1"), "2001:0db8:0000:0000::/64");
  assert.equal(normalizeClientIp("unknown"), "unknown");
});

void test("readAuthRateLimitConfig defaults are safe and invalid env falls back", () => {
  const def = readAuthRateLimitConfig({} as NodeJS.ProcessEnv);
  assert.equal(def.loginMaxFailures, 10);
  assert.equal(def.loginWindowMs, 15 * 60 * 1000);
  assert.equal(def.registerIpLimit, 20);
  const bad = readAuthRateLimitConfig({ AUTH_LOGIN_MAX_FAILURES: "banana", AUTH_REGISTER_IP_LIMIT: "-1" } as NodeJS.ProcessEnv);
  assert.equal(bad.loginMaxFailures, 10);
  assert.equal(bad.registerIpLimit, 20);
});
