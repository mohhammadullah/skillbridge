/* eslint-disable @typescript-eslint/no-explicit-any */
import { strict as assert } from "node:assert";
import test from "node:test";
import { BadRequestException, NotFoundException } from "@nestjs/common";
import { AppointmentServiceStatus, FavoriteTargetType, Prisma, ProductStatus, ServiceStatus } from "@skillbridge/prisma";
import { FavoritesService } from "./favorites.service";

class FakePrisma {
  public favorites: any[] = [];
  public services = [{ id: "svc-1", ownerId: "owner-1", status: ServiceStatus.APPROVED, isActive: true }];
  public products = [{ id: "prod-1", sellerId: "seller-1", status: ProductStatus.ACTIVE }];
  public appointmentServices = [{ id: "appt-1", providerUserId: "prov-1", status: AppointmentServiceStatus.ACTIVE }];
  public users = [{ id: "user-1", name: "User One", role: "FREELANCER" }];
  public businesses = [{ id: "biz-1", ownerId: "owner-2", status: "ACTIVE" }];

  public favorite = {
    findUnique: async ({ where }: any) => this.favorites.find((f) => f.userId === where.userId_targetType_targetId.userId && f.targetType === where.userId_targetType_targetId.targetType && f.targetId === where.userId_targetType_targetId.targetId) ?? null,
    create: async ({ data }: any) => {
      const dup = this.favorites.some((f) => f.userId === data.userId && f.targetType === data.targetType && f.targetId === data.targetId);
      if (dup) throw new Prisma.PrismaClientKnownRequestError("P2002", { code: "P2002", clientVersion: "test" } as any);
      const row = { id: `fav-${this.favorites.length + 1}`, createdAt: new Date(), ...data };
      this.favorites.push(row);
      return row;
    },
    delete: async ({ where }: any) => { this.favorites = this.favorites.filter((f) => f.id !== where.id); return {}; },
    deleteMany: async ({ where }: any) => { const before = this.favorites.length; this.favorites = this.favorites.filter((f) => !(f.userId === where.userId && f.targetType === where.targetType && f.targetId === where.targetId)); return { count: before - this.favorites.length }; },
    findMany: async ({ where }: any) => this.favorites.filter((f) => f.userId === where.userId && (!where.targetType || f.targetType === where.targetType)),
  };
  public service = { findFirst: async ({ where }: any) => this.services.find((s) => s.id === where.id && s.status === where.status && s.isActive === where.isActive) ?? null, findMany: async ({ where }: any) => this.services.filter((s) => where.id.in.includes(s.id)) };
  public product = { findFirst: async ({ where }: any) => this.products.find((p) => p.id === where.id && where.status.in.includes(p.status)) ?? null, findMany: async ({ where }: any) => this.products.filter((p) => where.id.in.includes(p.id)) };
  public appointmentService = { findFirst: async ({ where }: any) => this.appointmentServices.find((s) => s.id === where.id && s.status === where.status) ?? null, findMany: async ({ where }: any) => this.appointmentServices.filter((s) => where.id.in.includes(s.id)) };
  public user = { findUnique: async ({ where }: any) => this.users.find((u) => u.id === where.id) ?? null, findMany: async ({ where }: any) => this.users.filter((u) => where.id.in.includes(u.id)) };
  public localBusiness = { findFirst: async ({ where }: any) => this.businesses.find((b) => b.id === where.id && b.status === where.status) ?? null, findMany: async ({ where }: any) => this.businesses.filter((b) => where.id.in.includes(b.id) && b.status === "ACTIVE") };
}

function make() {
  const prisma = new FakePrisma();
  return { prisma, svc: new FavoritesService(prisma as any) };
}
const me = { id: "user-9" };

void test("toggle creates then removes a favorite", async () => {
  const { svc } = make();
  assert.deepEqual(await svc.toggle(me, FavoriteTargetType.SERVICE, "svc-1"), { favorited: true, targetType: "SERVICE", targetId: "svc-1" });
  assert.deepEqual(await svc.toggle(me, FavoriteTargetType.SERVICE, "svc-1"), { favorited: false, targetType: "SERVICE", targetId: "svc-1" });
});

void test("toggle rejects invisible or missing targets with 404", async () => {
  const { prisma, svc } = make();
  await assert.rejects(() => svc.toggle(me, FavoriteTargetType.SERVICE, "missing"), NotFoundException);
  (prisma.services[0] as any).status = ServiceStatus.PENDING_APPROVAL;
  await assert.rejects(() => svc.toggle(me, FavoriteTargetType.SERVICE, "svc-1"), NotFoundException);
  await assert.rejects(() => svc.toggle(me, FavoriteTargetType.PRODUCT, "missing"), NotFoundException);
  await assert.rejects(() => svc.toggle(me, FavoriteTargetType.PROVIDER, "missing"), NotFoundException);
});

void test("self-favorite is rejected for own listings and self", async () => {
  const { svc } = make();
  await assert.rejects(() => svc.toggle({ id: "owner-1" }, FavoriteTargetType.SERVICE, "svc-1"), BadRequestException);
  await assert.rejects(() => svc.toggle({ id: "seller-1" }, FavoriteTargetType.PRODUCT, "prod-1"), BadRequestException);
  await assert.rejects(() => svc.toggle({ id: "user-1" }, FavoriteTargetType.PROVIDER, "user-1"), BadRequestException);
});

void test("toggle race (P2002) resolves to favorited=true", async () => {
  const { prisma, svc } = make();
  prisma.favorites.push({ id: "fav-x", userId: "user-9", targetType: FavoriteTargetType.SERVICE, targetId: "svc-1", createdAt: new Date() });
  // Simulate race: findUnique misses, create hits unique constraint (fake enforces).
  const origFind = prisma.favorite.findUnique;
  prisma.favorite.findUnique = async () => null;
  const r = await svc.toggle(me, FavoriteTargetType.SERVICE, "svc-1");
  assert.equal(r.favorited, true);
  prisma.favorite.findUnique = origFind;
});

void test("list joins visible targets and filters orphans", async () => {
  const { prisma, svc } = make();
  await svc.toggle(me, FavoriteTargetType.SERVICE, "svc-1");
  await svc.toggle(me, FavoriteTargetType.PRODUCT, "prod-1");
  await svc.toggle(me, FavoriteTargetType.PROVIDER, "user-1");
  prisma.favorites.push({ id: "fav-orphan", userId: "user-9", targetType: FavoriteTargetType.SERVICE, targetId: "gone", createdAt: new Date() });
  const all = await svc.list(me, undefined, 1, 20);
  assert.equal(all.total, 3);
  assert.equal(all.items[0].target !== null, true);
  const onlyProducts = await svc.list(me, FavoriteTargetType.PRODUCT, 1, 20);
  assert.equal(onlyProducts.total, 1);
  assert.equal(onlyProducts.items[0].targetType, FavoriteTargetType.PRODUCT);
});

void test("remove is idempotent", async () => {
  const { svc } = make();
  assert.equal((await svc.remove(me, FavoriteTargetType.SERVICE, "svc-1")).favorited, false);
  await svc.toggle(me, FavoriteTargetType.SERVICE, "svc-1");
  assert.equal((await svc.remove(me, FavoriteTargetType.SERVICE, "svc-1")).favorited, false);
  assert.equal((await svc.remove(me, FavoriteTargetType.SERVICE, "svc-1")).favorited, false);
});
