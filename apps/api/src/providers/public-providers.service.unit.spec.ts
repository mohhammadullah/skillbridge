/* eslint-disable @typescript-eslint/no-explicit-any */
import { strict as assert } from "node:assert";
import test from "node:test";
import { NotFoundException } from "@nestjs/common";
import { PublicProvidersService } from "./public-providers.service";

function fakePrisma(overrides: Record<string, any> = {}) {
  const base: any = {
    user: { findUnique: async () => ({ id: "user-1", name: "Freelancer One", role: "FREELANCER", createdAt: new Date("2026-01-01T00:00:00Z") }) },
    providerVerification: { findMany: async () => [] },
    service: { findMany: async () => [] },
    appointmentService: { findMany: async () => [] },
    sellerProfile: { findUnique: async () => null },
    product: { findMany: async () => [] },
    review: {
      aggregate: async () => ({ _avg: { rating: null }, _count: { _all: 0 } }),
      findMany: async () => [],
    },
  };
  return { ...base, ...overrides };
}

test("public provider: unknown user throws 404", async () => {
  const svc = new PublicProvidersService(fakePrisma({ user: { findUnique: async () => null } }) as any);
  await assert.rejects(() => svc.getPublicProvider("missing"), NotFoundException);
});

test("public provider: queries select no private account fields", async () => {
  const captured: Array<{ model: string; args: any }> = [];
  const capture = (model: string, fn: (args: any) => Promise<any>) => async (args: any) => {
    captured.push({ model, args });
    return fn(args);
  };
  const svc = new PublicProvidersService(
    fakePrisma({
      user: { findUnique: capture("user", async () => ({ id: "user-1", name: "Freelancer One", role: "FREELANCER", createdAt: new Date("2026-01-01T00:00:00Z") })) },
      sellerProfile: { findUnique: capture("sellerProfile", async () => ({ id: "sp-1", displayName: "Shop", slug: "shop", description: "desc", status: "ACTIVE" })) },
      providerVerification: { findMany: capture("providerVerification", async () => []) },
    }) as any,
  );
  const result = await svc.getPublicProvider("user-1");
  const serialized = JSON.stringify(result);
  assert.ok(!serialized.includes("@example.com"), "seller email must never be exposed publicly");
  assert.ok(!("email" in result.user), "user email must not be selected");
  assert.equal(result.verified, false);
  assert.equal(result.sellerProfile?.displayName, "Shop");

  const selects = captured.map((c) => JSON.stringify(c.args?.select ?? {}));
  for (const sel of selects) {
    assert.ok(!sel.includes('"email":true'), `email must not be selected: ${sel.slice(0, 120)}`);
    assert.ok(!sel.includes('"phone":true'), `phone must not be selected: ${sel.slice(0, 120)}`);
    assert.ok(!sel.includes('"passwordHash":true'), "passwordHash must not be selected");
    assert.ok(!sel.includes("adminNote"), "verification adminNote must not be selected");
    assert.ok(!sel.includes("rejectionReason"), "verification rejectionReason must not be selected");
  }
  const userSelect = JSON.stringify(captured.find((c) => c.model === "user")?.args?.select ?? {});
  assert.ok(userSelect.includes('"name":true') && userSelect.includes('"role":true'), "user select keeps only public fields");
});

test("public provider: suspended seller profile and its products are hidden", async () => {
  let productQueried = false;
  const svc = new PublicProvidersService(
    fakePrisma({
      sellerProfile: { findUnique: async () => ({ id: "sp-1", displayName: "Shop", slug: "shop", description: null, status: "SUSPENDED" }) },
      product: {
        findMany: async () => {
          productQueried = true;
          return [{ id: "p-1" }];
        },
      },
    }) as any,
  );
  const result = await svc.getPublicProvider("user-1");
  assert.equal(result.sellerProfile, null);
  assert.deepEqual(result.products, []);
  assert.equal(productQueried, true, "products are queried but filtered out for non-active sellers");
});

test("public provider: approved verification sets verified badge data", async () => {
  const svc = new PublicProvidersService(
    fakePrisma({
      providerVerification: {
        findMany: async () => [
          { id: "v-1", type: "FREELANCER", professionalTitle: "Designer", bio: "Bio", experienceSummary: "5y", skills: ["UX"], serviceCategories: ["Design"], portfolioUrl: "https://example.com", profileUrl: null, reviewedAt: new Date() },
        ],
      },
    }) as any,
  );
  const result = await svc.getPublicProvider("user-1");
  assert.equal(result.verified, true);
  assert.equal(result.verifications[0].professionalTitle, "Designer");
});
