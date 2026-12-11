/* eslint-disable @typescript-eslint/no-explicit-any */
import { strict as assert } from "node:assert";
import test from "node:test";
import { ForbiddenException } from "@nestjs/common";
import { CommerceService, LOW_STOCK_THRESHOLD } from "./commerce.service";

function fakePrisma(captured: any[]) {
  const seller = { id: "seller-1", userId: "free-1", status: "ACTIVE" };
  return {
    sellerProfile: {
      findUnique: async () => seller,
    },
    productOrder: {
      groupBy: async () => [
        { status: "PAID", _count: { _all: 3 } },
        { status: "PROCESSING", _count: { _all: 1 } },
        { status: "DELIVERED", _count: { _all: 2 } },
      ],
      count: async (args: any) => {
        captured.push({ op: "productOrder.count", args });
        return args.where.payment?.isTestMode ? 2 : 1;
      },
    },
    product: {
      findMany: async (args: any) => {
        captured.push({ op: "product.findMany", args });
        return [{ id: "p-low", title: "Low", slug: "low", status: "ACTIVE", stockQuantity: 2, priceCents: 500, currency: "BDT" }];
      },
      count: async () => 7,
    },
    sellerEarning: {
      aggregate: async (args: any) => {
        captured.push({ op: "sellerEarning.aggregate", args });
        return args.where.payment.isTestMode
          ? { _sum: { grossAmountCents: 10000, platformFeeCents: 200, netAmountCents: 9800 }, _count: { _all: 1 } }
          : { _sum: { grossAmountCents: 50000, platformFeeCents: 1000, netAmountCents: 49000 }, _count: { _all: 2 } };
      },
    },
    ledgerEntry: {
      aggregate: async (args: any) => {
        captured.push({ op: "ledgerEntry.aggregate", args });
        return { _sum: { amountCents: args.where.payment.isTestMode ? 0 : 900 } };
      },
    },
    productOrderItem: {
      groupBy: async (args: any) => {
        captured.push({ op: "productOrderItem.groupBy", args });
        return args.where.order.payment.isTestMode
          ? [{ productId: "p-test", productTitle: "Test Prod", _sum: { quantity: 9, lineTotalCents: 9000 }, _count: { _all: 1 } }]
          : [{ productId: "p-real", productTitle: "Real Prod", _sum: { quantity: 4, lineTotalCents: 20000 }, _count: { _all: 2 } }];
      },
    },
  } as any;
}

const notifications = { create: async () => undefined } as any;

test("seller analytics: real and test money stay in separate blocks", async () => {
  const captured: any[] = [];
  const svc = new CommerceService(fakePrisma(captured), notifications);
  const result = await svc.getSellerAnalytics({ id: "free-1" } as any);

  assert.equal(result.earningsReal.grossCents, 50000);
  assert.equal(result.earningsReal.netCents, 49000);
  assert.equal(result.earningsReal.reversedCents, 900);
  assert.equal(result.earningsReal.netAfterReversalsCents, 48100);
  assert.equal(result.earningsTest.netCents, 9800);
  assert.equal(result.awaitingFulfillment.real, 1);
  assert.equal(result.awaitingFulfillment.test, 2);
  assert.equal(result.processing, 1);
  assert.equal(result.activeProducts, 7);
  assert.equal(result.lowStock[0].id, "p-low");
  assert.equal(result.topProductsReal[0].productId, "p-real");
  assert.equal(result.topProductsReal[0].unitsSold, 4);
  assert.equal(result.topProductsTest[0].productId, "p-test");

  // Every money query is scoped to the caller and split by isTestMode.
  for (const call of captured) {
    const s = JSON.stringify(call.args);
    assert.ok(s.includes("seller-1") || s.includes("free-1"), `${call.op} must be seller-scoped: ${s.slice(0, 160)}`);
  }
  const earningCalls = captured.filter((c) => c.op === "sellerEarning.aggregate");
  assert.ok(earningCalls.some((c) => c.args.where.payment.isTestMode === false));
  assert.ok(earningCalls.some((c) => c.args.where.payment.isTestMode === true));
  const lowStockCall = captured.find((c) => c.op === "product.findMany");
  assert.equal(lowStockCall.args.where.stockQuantity.lte, LOW_STOCK_THRESHOLD);
});

test("seller analytics: non-seller is forbidden", async () => {
  const prismaWithoutSeller = { sellerProfile: { findUnique: async () => null } } as any;
  const svc = new CommerceService(prismaWithoutSeller, notifications);
  await assert.rejects(() => svc.getSellerAnalytics({ id: "cust-1" } as any), ForbiddenException);
});
