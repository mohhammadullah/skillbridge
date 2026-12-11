/* eslint-disable @typescript-eslint/no-explicit-any */
import { strict as assert } from "node:assert";
import test from "node:test";
import { BadRequestException, ConflictException, ForbiddenException } from "@nestjs/common";
import { BookingStatus, OrderStatus, Prisma, ProductOrderStatus, ReviewStatus, UserRole } from "@skillbridge/prisma";
import { ReviewsService } from "./reviews.service";

type Order = { id: string; orderNumber: string; status: OrderStatus; customerId: string; freelancerId: string };
type Booking = { id: string; status: BookingStatus; customerId: string; freelancerId: string; serviceId: string };
type ProductOrder = { id: string; orderNumber: string; status: ProductOrderStatus; customerId: string; sellerId: string };
type Review = { id: string; orderId: string | null; bookingId: string | null; productOrderId: string | null; reviewerId: string; revieweeId: string; rating: number; comment: string | null; status: ReviewStatus; createdAt: Date; moderatedAt: Date | null; moderatedById: string | null };

class FakePrisma {
  public orders: Order[] = [{ id: "o1", orderNumber: "ORD-1", status: OrderStatus.COMPLETED, customerId: "cust-1", freelancerId: "free-1" }];
  public bookings: Booking[] = [{ id: "b1", status: BookingStatus.COMPLETED, customerId: "cust-1", freelancerId: "free-1", serviceId: "svc-1" }];
  public productOrders: ProductOrder[] = [
    { id: "po1", orderNumber: "PO-1", status: ProductOrderStatus.DELIVERED, customerId: "cust-1", sellerId: "seller-1" },
    { id: "po2", orderNumber: "PO-2", status: ProductOrderStatus.SHIPPED, customerId: "cust-1", sellerId: "seller-1" },
  ];
  public reviews: Review[] = [];
  public order = { findUnique: async ({ where }: { where: { id: string } }) => this.orders.find((o) => o.id === where.id) ?? null };
  public booking = { findUnique: async ({ where }: { where: { id: string } }) => this.bookings.find((b) => b.id === where.id) ?? null };
  public productOrder = { findUnique: async ({ where }: { where: { id: string } }) => this.productOrders.find((o) => o.id === where.id) ?? null };
  public product = { findUnique: async ({ where }: { where: { id: string } }) => (where.id === "prod-1" ? { id: "prod-1" } : null) };
  public productOrderItem = { findMany: async ({ where }: any) => (where.productId === "prod-1" ? [{ orderId: "po1" }] : []) };
  public review = {
    create: async ({ data }: any) => { const dup = this.reviews.some((r) => r.reviewerId === data.reviewerId && ((data.orderId && r.orderId === data.orderId) || (data.bookingId && r.bookingId === data.bookingId) || (data.productOrderId && r.productOrderId === data.productOrderId))); if (dup) { throw new Prisma.PrismaClientKnownRequestError("P2002", { code: "P2002", clientVersion: "test" } as any); } const row: Review = { id: `r-${this.reviews.length + 1}`, orderId: null, bookingId: null, productOrderId: null, createdAt: new Date(), moderatedAt: null, moderatedById: null, ...data }; this.reviews.push(row); return this.hydrate(row); },
    findMany: async ({ where }: any = {}) => this.reviews.filter((r) => (!where.revieweeId || r.revieweeId === where.revieweeId) && (!where.status || r.status === where.status) && (!where.reviewerId || r.reviewerId === where.reviewerId) && (!where.productOrderId?.in || where.productOrderId.in.includes(r.productOrderId))).map((r) => this.hydrate(r)),
    count: async ({ where }: any) => this.reviews.filter((r) => (!where.revieweeId || r.revieweeId === where.revieweeId) && (!where.status || r.status === where.status) && (!where.reviewerId || r.reviewerId === where.reviewerId) && (!where.productOrderId?.in || where.productOrderId.in.includes(r.productOrderId))).length,
    aggregate: async ({ where }: any) => { const rows = this.reviews.filter((r) => (!where.revieweeId || r.revieweeId === where.revieweeId) && (!where.status || r.status === where.status) && (!where.productOrderId?.in || where.productOrderId.in.includes(r.productOrderId))); return { _avg: { rating: rows.length ? rows.reduce((s, r) => s + r.rating, 0) / rows.length : null }, _count: { _all: rows.length } }; },
    findUnique: async ({ where }: { where: { id: string } }) => { const r = this.reviews.find((x) => x.id === where.id); return r ? this.hydrate(r) : null; },
    update: async ({ where, data }: any) => { const r = this.reviews.find((x) => x.id === where.id)!; Object.assign(r, data); return this.hydrate(r); },
  };
  public async $transaction<T>(fn: (tx: this) => Promise<T>): Promise<T> { return fn(this); }
  private hydrate(r: Review) { return { ...r, reviewer: { id: r.reviewerId, name: "C", role: "CUSTOMER" }, reviewee: { id: r.revieweeId, name: "F", role: "FREELANCER" }, order: r.orderId ? { id: r.orderId, orderNumber: "ORD-1", status: OrderStatus.COMPLETED } : null, booking: r.bookingId ? { id: r.bookingId, status: BookingStatus.COMPLETED, serviceId: "svc-1" } : null, productOrder: r.productOrderId ? { id: r.productOrderId, orderNumber: "PO-1", status: ProductOrderStatus.DELIVERED } : null }; }
}

function make() {
  const prisma = new FakePrisma();
  const notifications = { create: async () => ({}) };
  const audit = { log: async () => ({}) }; const svc = new ReviewsService(prisma as any, notifications as any, audit as any);
  return { prisma, svc };
}

void test("eligible customer can review completed own order", async () => {
  const { svc } = make();
  const r = await svc.create({ id: "cust-1", role: UserRole.CUSTOMER }, { orderId: "o1", rating: 5, comment: "Great" });
  assert.equal(r.revieweeId, "free-1");
  assert.equal(r.reviewerId, "cust-1");
});

void test("incomplete order cannot be reviewed", async () => {
  const { prisma, svc } = make();
  prisma.orders[0].status = OrderStatus.IN_PROGRESS;
  await assert.rejects(() => svc.create({ id: "cust-1", role: UserRole.CUSTOMER }, { orderId: "o1", rating: 5 }), ConflictException);
});

void test("cross-user cannot review someone else's order", async () => {
  const { svc } = make();
  await assert.rejects(() => svc.create({ id: "other-1", role: UserRole.CUSTOMER }, { orderId: "o1", rating: 5 }), ForbiddenException);
});

void test("duplicate review is rejected", async () => {
  const { svc } = make();
  await svc.create({ id: "cust-1", role: UserRole.CUSTOMER }, { orderId: "o1", rating: 5 });
  await assert.rejects(() => svc.create({ id: "cust-1", role: UserRole.CUSTOMER }, { orderId: "o1", rating: 4 }), ConflictException);
});

void test("invalid rating rejected", async () => {
  const { svc } = make();
  await assert.rejects(() => svc.create({ id: "cust-1", role: UserRole.CUSTOMER }, { orderId: "o1", rating: 6 }), BadRequestException);
});

void test("F-5 eligible customer can review completed own booking; parties derived from booking", async () => {
  const { svc } = make();
  const r = await svc.create({ id: "cust-1", role: UserRole.CUSTOMER }, { bookingId: "b1", rating: 4, comment: "Good service" });
  assert.equal(r.reviewerId, "cust-1");
  assert.equal(r.revieweeId, "free-1");
  assert.equal(r.bookingId, "b1");
  assert.equal(r.orderId, null);
});

void test("F-5 incomplete booking cannot be reviewed", async () => {
  const { prisma, svc } = make();
  prisma.bookings[0].status = BookingStatus.ACCEPTED;
  await assert.rejects(() => svc.create({ id: "cust-1", role: UserRole.CUSTOMER }, { bookingId: "b1", rating: 5 }), ConflictException);
});

void test("F-5 cross-customer cannot review someone else's booking (IDOR)", async () => {
  const { svc } = make();
  await assert.rejects(() => svc.create({ id: "other-1", role: UserRole.CUSTOMER }, { bookingId: "b1", rating: 5 }), ForbiddenException);
});

void test("F-5 duplicate booking review is rejected", async () => {
  const { svc } = make();
  await svc.create({ id: "cust-1", role: UserRole.CUSTOMER }, { bookingId: "b1", rating: 5 });
  await assert.rejects(() => svc.create({ id: "cust-1", role: UserRole.CUSTOMER }, { bookingId: "b1", rating: 3 }), ConflictException);
});

void test("F-5 exactly one source is required (both or neither rejected)", async () => {
  const { svc } = make();
  await assert.rejects(() => svc.create({ id: "cust-1", role: UserRole.CUSTOMER }, { orderId: "o1", bookingId: "b1", rating: 5 }), BadRequestException);
  await assert.rejects(() => svc.create({ id: "cust-1", role: UserRole.CUSTOMER }, { rating: 5 }), BadRequestException);
});

void test("F-5 spoofed reviewer/target fields cannot override booking-derived identities", async () => {
  const { svc } = make();
  const forged = { bookingId: "b1", rating: 5, reviewerId: "evil-1", revieweeId: "evil-2" } as any;
  const r = await svc.create({ id: "cust-1", role: UserRole.CUSTOMER }, forged);
  assert.equal(r.reviewerId, "cust-1");
  assert.equal(r.revieweeId, "free-1");
});

void test("F-5 freelancer cannot review own booking (self-review guard)", async () => {
  const { svc } = make();
  await assert.rejects(() => svc.create({ id: "free-1", role: UserRole.ADMIN }, { bookingId: "b1", rating: 5 }), BadRequestException);
});

void test("F-5 provider rating aggregation includes booking-source reviews", async () => {
  const { svc } = make();
  await svc.create({ id: "cust-1", role: UserRole.CUSTOMER }, { orderId: "o1", rating: 5 });
  await svc.create({ id: "cust-1", role: UserRole.CUSTOMER }, { bookingId: "b1", rating: 3 });
  const agg = await svc.listForProvider("free-1", 1, 20);
  assert.equal(agg.summary.totalReviews, 2);
  assert.equal(agg.summary.averageRating, 4);
});

void test("REV-01 eligible customer can review delivered product order; parties from order, sourceKind exposed", async () => {
  const { svc } = make();
  const r = await svc.create({ id: "cust-1", role: UserRole.CUSTOMER }, { productOrderId: "po1", rating: 5, comment: "Fast delivery" });
  assert.equal(r.reviewerId, "cust-1");
  assert.equal(r.revieweeId, "seller-1");
  assert.equal(r.productOrderId, "po1");
  assert.equal(r.sourceKind, "PRODUCT_ORDER");
  assert.equal(r.verifiedTransaction, true);
});

void test("REV-01 undelivered product order cannot be reviewed", async () => {
  const { svc } = make();
  await assert.rejects(() => svc.create({ id: "cust-1", role: UserRole.CUSTOMER }, { productOrderId: "po2", rating: 5 }), ConflictException);
});

void test("REV-01 cross-user cannot review someone else's product order (IDOR)", async () => {
  const { svc } = make();
  await assert.rejects(() => svc.create({ id: "other-1", role: UserRole.CUSTOMER }, { productOrderId: "po1", rating: 5 }), ForbiddenException);
});

void test("REV-01 duplicate product-order review is rejected", async () => {
  const { svc } = make();
  await svc.create({ id: "cust-1", role: UserRole.CUSTOMER }, { productOrderId: "po1", rating: 5 });
  await assert.rejects(() => svc.create({ id: "cust-1", role: UserRole.CUSTOMER }, { productOrderId: "po1", rating: 4 }), ConflictException);
});

void test("REV-01 seller cannot review own product order (self-review guard)", async () => {
  const { svc } = make();
  await assert.rejects(() => svc.create({ id: "seller-1", role: UserRole.ADMIN }, { productOrderId: "po1", rating: 5 }), BadRequestException);
});

void test("REV-01 two sources at once are rejected (exactly-one across three)", async () => {
  const { svc } = make();
  await assert.rejects(() => svc.create({ id: "cust-1", role: UserRole.CUSTOMER }, { orderId: "o1", productOrderId: "po1", rating: 5 }), BadRequestException);
});

void test("REV-01 product review list contains only reviews for orders with that product + seller aggregate includes it", async () => {
  const { svc } = make();
  await svc.create({ id: "cust-1", role: UserRole.CUSTOMER }, { productOrderId: "po1", rating: 4 });
  const forProduct = await svc.listForProduct("prod-1", 1, 20);
  assert.equal(forProduct.summary.totalReviews, 1);
  assert.equal(forProduct.items[0].sourceKind, "PRODUCT_ORDER");
  const forSeller = await svc.listForProvider("seller-1", 1, 20);
  assert.equal(forSeller.summary.totalReviews, 1);
  assert.equal(forSeller.items[0].verifiedTransaction, true);
  await assert.rejects(() => svc.listForProduct("missing-product", 1, 20), (e: any) => e.status === 404);
});

void test("only admin can moderate", async () => {
  const { svc } = make();
  const r = await svc.create({ id: "cust-1", role: UserRole.CUSTOMER }, { orderId: "o1", rating: 5 });
  await assert.rejects(() => svc.moderate({ id: "cust-1", role: UserRole.CUSTOMER }, r.id, ReviewStatus.HIDDEN), ForbiddenException);
  const hidden = await svc.moderate({ id: "admin-1", role: UserRole.ADMIN }, r.id, ReviewStatus.HIDDEN);
  assert.equal(hidden.status, ReviewStatus.HIDDEN);
});
