/* eslint-disable @typescript-eslint/no-explicit-any */
import { strict as assert } from "node:assert";
import test from "node:test";
import { ForbiddenException, NotFoundException } from "@nestjs/common";
import { CommerceService } from "./commerce.service";

class FakePrisma {
  public sellers = [
    { id: "seller-1", userId: "free-1", status: "ACTIVE" },
    { id: "seller-2", userId: "free-2", status: "ACTIVE" },
  ];
  public products = [
    { id: "p1", sellerProfileId: "seller-1", title: "Mine", status: "DRAFT" },
    { id: "p2", sellerProfileId: "seller-2", title: "Theirs", status: "ACTIVE" },
  ];
  public sellerProfile = {
    findUnique: async ({ where }: any) => this.sellers.find((s) => s.userId === where.userId) ?? null,
  };
  public product = {
    findUnique: async ({ where }: any) => this.products.find((p) => p.id === where.id) ?? null,
  };
}

function make() {
  return new CommerceService(new FakePrisma() as any, {} as any);
}

void test("getMyProduct returns own product (including drafts)", async () => {
  const svc = make();
  const p: any = await svc.getMyProduct({ id: "free-1" } as any, "p1");
  assert.equal(p.title, "Mine");
});

void test("getMyProduct hides other sellers' products as not found", async () => {
  const svc = make();
  await assert.rejects(() => svc.getMyProduct({ id: "free-1" } as any, "p2"), NotFoundException);
  await assert.rejects(() => svc.getMyProduct({ id: "free-1" } as any, "missing"), NotFoundException);
});

void test("getMyProduct requires an active seller profile", async () => {
  const svc = make();
  await assert.rejects(() => svc.getMyProduct({ id: "nobody" } as any, "p1"), ForbiddenException);
});
