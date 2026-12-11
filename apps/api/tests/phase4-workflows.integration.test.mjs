/* eslint-env node */
/* global process, console, Buffer, fetch */
import { strict as assert } from "node:assert";
import test from "node:test";
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

function loadEnv(file) {
  try {
    const txt = fs.readFileSync(file, "utf8");
    for (const line of txt.split(/\r?\n/)) {
      const m = line.match(/^([A-Z_][A-Z0-9_]*)=(.*)$/);
      if (m && !process.env[m[1]]) {
        let v = m[2].trim();
        if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
        process.env[m[1]] = v;
      }
    }
  } catch { /* ignore */ }
}

loadEnv(path.resolve("prisma/.env"));
const baseUrl = process.env.DATABASE_URL;
if (!baseUrl) throw new Error("DATABASE_URL is required for integration test");
const schema = `phase4_wf_${Date.now()}`;
const testUrl = baseUrl.includes("?") ? `${baseUrl}&schema=${schema}` : `${baseUrl}?schema=${schema}`;

process.env.DATABASE_URL = testUrl;
process.env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || "test_access_secret_1234567890";
process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || "test_refresh_secret_1234567890";
process.env.CORS_ORIGIN = "http://localhost:3001";
process.env.PORT = "0";

const { PrismaClient } = require(require.resolve("@prisma/client", { paths: [path.resolve("prisma")] }));
function prisma() { return new PrismaClient({ datasources: { db: { url: testUrl } } }); }

async function bootstrapDb() {
  const admin = new PrismaClient({ datasources: { db: { url: baseUrl } } });
  await admin.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
  await admin.$disconnect();
  execSync("pnpm --filter @skillbridge/prisma exec prisma migrate deploy", { cwd: path.resolve("."), env: { ...process.env, DATABASE_URL: testUrl }, stdio: "pipe" });
  const p = prisma();
  const stamp = Date.now();
  const adminUser = await p.user.create({ data: { email: `p4admin_${stamp}@test.local`, name: "Admin", passwordHash: "hash", role: "ADMIN" } });
  const custA = await p.user.create({ data: { email: `p4ca_${stamp}@test.local`, name: "Cust A", passwordHash: "hash", role: "CUSTOMER" } });
  const custB = await p.user.create({ data: { email: `p4cb_${stamp}@test.local`, name: "Cust B", passwordHash: "hash", role: "CUSTOMER" } });
  const freeA = await p.user.create({ data: { email: `p4fa_${stamp}@test.local`, name: "Free A", passwordHash: "hash", role: "FREELANCER" } });
  const freeB = await p.user.create({ data: { email: `p4fb_${stamp}@test.local`, name: "Free B", passwordHash: "hash", role: "FREELANCER" } });
  const sellerA = await p.sellerProfile.create({ data: { userId: freeA.id, displayName: "Seller A", slug: `p4-seller-a-${stamp}`, status: "ACTIVE" } });
  const productA = await p.product.create({ data: { sellerId: freeA.id, sellerProfileId: sellerA.id, title: "Prod A P4", slug: `p4-prod-a-${stamp}`, description: "Description long enough", priceCents: 12500, currency: "BDT", stockQuantity: 3, status: "ACTIVE" } });
  const productDraft = await p.product.create({ data: { sellerId: freeA.id, sellerProfileId: sellerA.id, title: "Prod Draft P4", slug: `p4-prod-draft-${stamp}`, description: "Description long enough", priceCents: 9900, currency: "BDT", stockQuantity: 1, status: "DRAFT" } });

  function orderData(orderNumber, status, items) {
    return {
      orderNumber, customer: { connect: { id: custA.id } }, seller: { connect: { id: freeA.id } }, sellerProfile: { connect: { id: sellerA.id } },
      subtotalCents: 25000, totalCents: 25000, currency: "BDT", status,
      shippingName: "Cust A", shippingPhone: "+8801000000000", shippingAddressLine1: "Street 1", shippingCity: "Dhaka", shippingCountry: "BD",
      items: { create: items },
    };
  }
  const itemA = { product: { connect: { id: productA.id } }, sellerProfile: { connect: { id: sellerA.id } }, productTitle: "Prod A P4", unitPriceCents: 12500, quantity: 2, lineTotalCents: 25000, currency: "BDT" };
  const poDelivered = await p.productOrder.create({ data: orderData(`PO-P4-D-${stamp}`, "DELIVERED", [itemA]) });
  const poPaid = await p.productOrder.create({ data: orderData(`PO-P4-P-${stamp}`, "PAID", [itemA]) });

  const category = await p.serviceCategory.create({ data: { name: "Cat P4", slug: `p4-cat-${stamp}` } });
  const svcRemote = await p.service.create({ data: { title: "Remote Svc P4", slug: `p4-svc-remote-${stamp}`, description: "Desc long enough for remote service", categoryId: category.id, ownerId: freeA.id, type: "DIGITAL", deliveryMode: "REMOTE", status: "APPROVED", isActive: true, priceCents: 10000, currency: "BDT", deliveryTimeDays: 2 } });
  const svcFav = await p.service.create({ data: { title: "Fav Svc P4", slug: `p4-svc-fav-${stamp}`, description: "Desc long enough for favorite service", categoryId: category.id, ownerId: freeA.id, type: "DIGITAL", deliveryMode: "REMOTE", status: "APPROVED", isActive: true, priceCents: 11000, currency: "BDT", deliveryTimeDays: 2 } });
  const svcDraft = await p.service.create({ data: { title: "Draft Svc P4", slug: `p4-svc-draft-${stamp}`, description: "Desc long enough for draft service", categoryId: category.id, ownerId: freeA.id, type: "DIGITAL", deliveryMode: "REMOTE", status: "DRAFT", isActive: true, priceCents: 9000, currency: "BDT", deliveryTimeDays: 2 } });
  const svcOnsite = await p.service.create({ data: { title: "Onsite Svc P4", slug: `p4-svc-onsite-${stamp}`, description: "Desc long enough for onsite service", categoryId: category.id, ownerId: freeA.id, type: "PHYSICAL", deliveryMode: "ONSITE", status: "APPROVED", isActive: true, priceCents: 20000, currency: "BDT", deliveryTimeDays: 2 } });
  await p.serviceArea.create({ data: { serviceId: svcOnsite.id, city: "Dhaka", district: "Mirpur", latitude: 23.8223, longitude: 90.3654, radiusKm: 25 } });
  const svcLegacy = await p.service.create({ data: { title: "Legacy Svc P4", slug: `p4-svc-legacy-${stamp}`, description: "Desc long enough for legacy service", categoryId: category.id, ownerId: freeA.id, type: "PHYSICAL", deliveryMode: "ONSITE", status: "APPROVED", isActive: true, priceCents: 18000, currency: "BDT", deliveryTimeDays: 2, locationCity: "Dhaka Division" } });

  const completedBooking = await p.booking.create({ data: { customerId: custA.id, freelancerId: freeA.id, serviceId: svcRemote.id, startAt: new Date("2026-01-05T09:00:00.000Z"), endAt: new Date("2026-01-05T10:00:00.000Z"), timezone: "UTC", status: "COMPLETED" } });

  // Marketplace booking availability for freeA: every weekday 09:00-17:00 UTC, 60-min slots.
  const availability = await p.freelancerAvailability.create({ data: { freelancerId: freeA.id, timezone: "UTC", slotDurationMinutes: 60, bufferMinutes: 0 } });
  for (let dayOfWeek = 0; dayOfWeek <= 6; dayOfWeek++) {
    await p.freelancerWeeklyAvailability.create({ data: { availabilityId: availability.id, dayOfWeek, startTime: "09:00", endTime: "17:00", isEnabled: true } });
  }

  const providerProfile = await p.appointmentProviderProfile.create({ data: { userId: freeA.id, displayName: "Provider A", slug: `p4-provider-a-${stamp}`, timezone: "UTC", acceptsOnline: true, acceptsInPerson: true, locationLabel: "Mirpur studio" } });
  for (let dayOfWeek = 0; dayOfWeek <= 6; dayOfWeek++) {
    await p.appointmentAvailabilityRule.create({ data: { providerProfileId: providerProfile.id, dayOfWeek, startTime: "09:00", endTime: "17:00", isActive: true } });
  }
  const apptInPerson = await p.appointmentService.create({ data: { providerUserId: freeA.id, providerProfileId: providerProfile.id, title: "In Person Appt P4", slug: `p4-appt-ip-${stamp}`, description: "In person appointment service description", durationMin: 60, priceMinor: 15000, currency: "BDT", mode: "IN_PERSON", status: "ACTIVE" } });
  await p.serviceArea.create({ data: { appointmentServiceId: apptInPerson.id, city: "Dhaka", district: "Mirpur", latitude: 23.8223, longitude: 90.3654, radiusKm: 25 } });
  const apptOnline = await p.appointmentService.create({ data: { providerUserId: freeA.id, providerProfileId: providerProfile.id, title: "Online Appt P4", slug: `p4-appt-on-${stamp}`, description: "Online appointment service description", durationMin: 60, priceMinor: 15000, currency: "BDT", mode: "ONLINE", status: "ACTIVE" } });

  const business = await p.localBusiness.create({ data: { ownerId: freeB.id, name: "P4 Bakery", slug: `p4-bakery-${stamp}`, description: "A test bakery for phase four", addressLine1: "House 1 Road 2", district: "Dhaka", area: "Mirpur", status: "ACTIVE" } });

  const bookingDate = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  return { p, adminUser, custA, custB, freeA, freeB, productA, productDraft, poDelivered, poPaid, category, svcRemote, svcFav, svcDraft, svcOnsite, svcLegacy, completedBooking, apptInPerson, apptOnline, business, bookingDate };
}

function b64url(obj) { return Buffer.from(JSON.stringify(obj)).toString('base64url'); }
function tokenFor(user) {
  const crypto = require('node:crypto');
  const header = b64url({ alg: 'HS256', typ: 'JWT' });
  const payload = b64url({ sub: user.id, email: user.email, role: user.role, typ: 'access', iat: Math.floor(Date.now()/1000), exp: Math.floor(Date.now()/1000)+900 });
  const data = header + '.' + payload;
  const sig = crypto.createHmac('sha256', process.env.JWT_ACCESS_SECRET).update(data).digest('base64url');
  return data + '.' + sig;
}

async function req(base, method, route, { token, body } = {}) {
  const res = await fetch(`${base}${route}`, {
    method,
    headers: {
      ...(body ? { "content-type": "application/json" } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = null;
  const text = await res.text();
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  return { status: res.status, data };
}

async function main() {
  const seed = await bootstrapDb();
  const { p, adminUser, custA, custB, freeA, freeB, productA, productDraft, poDelivered, poPaid, category, svcRemote, svcFav, svcDraft, svcOnsite, svcLegacy, completedBooking, apptInPerson, apptOnline, business, bookingDate } = seed;
  const { NestFactory } = require("@nestjs/core");
  const { ValidationPipe } = require("@nestjs/common");
  const { AppModule } = require(path.resolve("apps/api/dist/app.module.js"));
  const app = await NestFactory.create(AppModule, { logger: false, rawBody: true });
  app.setGlobalPrefix("api", { exclude: ["health"] });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true, transformOptions: { enableImplicitConversion: false } }));
  await app.listen(0, "127.0.0.1");
  const base = await app.getUrl();
  const custATok = tokenFor(custA); const custBTok = tokenFor(custB); const freeATok = tokenFor(freeA); const freeBTok = tokenFor(freeB); const adminTok = tokenFor(adminUser);

  try {
    await test("REV-01/02: product-order review create, sourceKind, duplicate, ownership, delivered-only, exactly-one", async () => {
      const created = await req(base, "POST", "/api/reviews", { token: custATok, body: { productOrderId: poDelivered.id, rating: 5, comment: "Great product P4" } });
      assert.ok([200, 201].includes(created.status), JSON.stringify(created.data));
      assert.equal(created.data.sourceKind, "PRODUCT_ORDER");
      assert.equal(created.data.verifiedTransaction, true);
      assert.equal(created.data.productOrderId, poDelivered.id);
      assert.equal(created.data.reviewerId, custA.id, "reviewer trusted from order, not client");
      assert.equal(created.data.revieweeId, freeA.id, "reviewee is the seller, trusted from order");

      const dup = await req(base, "POST", "/api/reviews", { token: custATok, body: { productOrderId: poDelivered.id, rating: 4, comment: "Again" } });
      assert.equal(dup.status, 409, JSON.stringify(dup.data));

      const otherCust = await req(base, "POST", "/api/reviews", { token: custBTok, body: { productOrderId: poDelivered.id, rating: 1, comment: "Not mine" } });
      assert.equal(otherCust.status, 403);

      const paidOnly = await req(base, "POST", "/api/reviews", { token: custATok, body: { productOrderId: poPaid.id, rating: 5, comment: "Too early" } });
      assert.equal(paidOnly.status, 409, "only DELIVERED product orders are reviewable");

      const twoSources = await req(base, "POST", "/api/reviews", { token: custATok, body: { productOrderId: poPaid.id, bookingId: completedBooking.id, rating: 5 } });
      assert.equal(twoSources.status, 400, "exactly one source required");

      const sellerSelf = await req(base, "POST", "/api/reviews", { token: freeATok, body: { productOrderId: poDelivered.id, rating: 5 } });
      assert.equal(sellerSelf.status, 403, "freelancer role cannot submit reviews");

      const listForProduct = await req(base, "GET", `/api/reviews/product/${productA.id}`);
      assert.equal(listForProduct.status, 200);
      const match = listForProduct.data.items.find((r) => r.productOrderId === poDelivered.id);
      assert.ok(match, "product review list contains the delivered-order review");
      assert.equal(match.sourceKind, "PRODUCT_ORDER");
      assert.equal(match.productOrder.orderNumber, poDelivered.orderNumber);
    });

    await test("REV-02: booking review sourceKind and provider aggregate includes both kinds", async () => {
      const created = await req(base, "POST", "/api/reviews", { token: custATok, body: { bookingId: completedBooking.id, rating: 4, comment: "Good booking P4" } });
      assert.ok([200, 201].includes(created.status), JSON.stringify(created.data));
      assert.equal(created.data.sourceKind, "BOOKING");
      assert.equal(created.data.verifiedTransaction, true);

      const providerList = await req(base, "GET", `/api/reviews/provider/${freeA.id}`);
      assert.equal(providerList.status, 200);
      const kinds = providerList.data.items.map((r) => r.sourceKind).sort();
      assert.deepEqual(kinds, ["BOOKING", "PRODUCT_ORDER"]);
      assert.equal(providerList.data.summary.totalReviews, 2);
      assert.equal(providerList.data.summary.averageRating, 4.5);
      assert.ok(providerList.data.items.every((r) => r.verifiedTransaction === true));
    });

    await test("VER-01: submit, duplicate-active blocked, NEEDS_INFORMATION note required, resubmit same row resets to PENDING", async () => {
      const payload = { type: "FREELANCER", fullName: "Free B P4", professionalTitle: "Designer", bio: "Experienced designer with a decade of practice", experienceSummary: "Ten years of experience", skills: ["UX"], serviceCategories: ["Design"] };
      const submitted = await req(base, "POST", "/api/provider-verification", { token: freeBTok, body: payload });
      assert.ok([200, 201].includes(submitted.status), JSON.stringify(submitted.data));
      assert.equal(submitted.data.status, "PENDING");
      const appId = submitted.data.id;

      const dup = await req(base, "POST", "/api/provider-verification", { token: freeBTok, body: payload });
      assert.equal(dup.status, 409, "second active application blocked");

      const noNote = await req(base, "PATCH", `/api/provider-verification/${appId}/review`, { token: adminTok, body: { status: "NEEDS_INFORMATION" } });
      assert.equal(noNote.status, 400, "note/reason required for NEEDS_INFORMATION");

      const needsInfo = await req(base, "PATCH", `/api/provider-verification/${appId}/review`, { token: adminTok, body: { status: "NEEDS_INFORMATION", adminNote: "Portfolio link needs more detail" } });
      assert.ok([200, 201].includes(needsInfo.status), JSON.stringify(needsInfo.data));
      assert.equal(needsInfo.data.status, "NEEDS_INFORMATION");

      const outsider = await req(base, "GET", `/api/provider-verification/${appId}`, { token: custATok });
      assert.equal(outsider.status, 403, "other users cannot read the application");

      const resubmitted = await req(base, "POST", "/api/provider-verification", { token: freeBTok, body: { ...payload, bio: "Updated bio with detailed portfolio evidence included", portfolioUrl: "https://example.com/portfolio" } });
      assert.ok([200, 201].includes(resubmitted.status), JSON.stringify(resubmitted.data));
      assert.equal(resubmitted.data.id, appId, "resubmit reuses the NEEDS_INFORMATION row");
      assert.equal(resubmitted.data.status, "PENDING");
      assert.equal(resubmitted.data.adminNote, null);
      assert.equal(resubmitted.data.rejectionReason, null);
      assert.match(resubmitted.data.bio, /Updated bio/);
      const stored = await p.providerVerification.findUnique({ where: { id: appId } });
      assert.equal(stored.status, "PENDING");
      assert.equal(stored.portfolioUrl, "https://example.com/portfolio");
    });

    await test("LOC-02: favorites toggle/list across types, self+invisible rejected, ownership isolation, unpublish filtered, remove", async () => {
      const unauth = await req(base, "POST", "/api/favorites/toggle", { body: { targetType: "SERVICE", targetId: svcFav.id } });
      assert.equal(unauth.status, 401);

      const t1 = await req(base, "POST", "/api/favorites/toggle", { token: custATok, body: { targetType: "SERVICE", targetId: svcFav.id } });
      assert.ok([200, 201].includes(t1.status), JSON.stringify(t1.data));
      assert.equal(t1.data.favorited, true);
      const t2 = await req(base, "POST", "/api/favorites/toggle", { token: custATok, body: { targetType: "SERVICE", targetId: svcFav.id } });
      assert.equal(t2.data.favorited, false, "second toggle removes");
      const t3 = await req(base, "POST", "/api/favorites/toggle", { token: custATok, body: { targetType: "SERVICE", targetId: svcFav.id } });
      assert.equal(t3.data.favorited, true);

      assert.equal((await req(base, "POST", "/api/favorites/toggle", { token: freeATok, body: { targetType: "SERVICE", targetId: svcFav.id } })).status, 400, "cannot favorite own service");
      assert.equal((await req(base, "POST", "/api/favorites/toggle", { token: custATok, body: { targetType: "SERVICE", targetId: svcDraft.id } })).status, 404, "draft service is not favoritable");
      assert.equal((await req(base, "POST", "/api/favorites/toggle", { token: freeATok, body: { targetType: "PRODUCT", targetId: productA.id } })).status, 400, "cannot favorite own product");
      assert.equal((await req(base, "POST", "/api/favorites/toggle", { token: custATok, body: { targetType: "PRODUCT", targetId: productDraft.id } })).status, 404, "draft product is not favoritable");
      assert.equal((await req(base, "POST", "/api/favorites/toggle", { token: custATok, body: { targetType: "PROVIDER", targetId: custA.id } })).status, 400, "cannot favorite yourself");

      for (const [targetType, targetId] of [["PRODUCT", productA.id], ["PROVIDER", freeA.id], ["APPOINTMENT_SERVICE", apptOnline.id], ["LOCAL_BUSINESS", business.id]]) {
        const r = await req(base, "POST", "/api/favorites/toggle", { token: custATok, body: { targetType, targetId } });
        assert.ok([200, 201].includes(r.status) && r.data.favorited === true, `${targetType}: ${JSON.stringify(r.data)}`);
      }

      const mine = await req(base, "GET", "/api/favorites?limit=50", { token: custATok });
      assert.equal(mine.status, 200);
      const byType = new Map(mine.data.items.map((i) => [`${i.targetType}:${i.targetId}`, i]));
      assert.ok(byType.has(`SERVICE:${svcFav.id}`) && byType.get(`SERVICE:${svcFav.id}`).target?.title === "Fav Svc P4");
      assert.ok(byType.has(`PRODUCT:${productA.id}`));
      assert.ok(byType.has(`PROVIDER:${freeA.id}`));
      assert.ok(byType.has(`APPOINTMENT_SERVICE:${apptOnline.id}`));
      assert.ok(byType.has(`LOCAL_BUSINESS:${business.id}`));

      const otherList = await req(base, "GET", "/api/favorites?limit=50", { token: custBTok });
      assert.equal(otherList.status, 200);
      assert.equal(otherList.data.items.length, 0, "favorites are per-user");

      // Unpublishing the service removes it from the visible list (row kept, filtered).
      await p.service.update({ where: { id: svcFav.id }, data: { isActive: false } });
      const afterUnpublish = await req(base, "GET", "/api/favorites?limit=50", { token: custATok });
      assert.ok(!afterUnpublish.data.items.some((i) => i.targetId === svcFav.id), "unpublished target filtered out");

      const removed = await req(base, "DELETE", "/api/favorites", { token: custATok, body: { targetType: "PRODUCT", targetId: productA.id } });
      assert.ok([200, 201].includes(removed.status), JSON.stringify(removed.data));
      assert.equal(removed.data.favorited, false);
      const afterRemove = await req(base, "GET", "/api/favorites?type=PRODUCT", { token: custATok });
      assert.equal(afterRemove.data.items.length, 0);
    });

    await test("LOC-01 search: city (legacy+area), district equality, radius match/exclusion, lat/lng pair required", async () => {
      const byCity = await req(base, "GET", "/api/services?city=Dhaka&limit=50");
      assert.equal(byCity.status, 200, JSON.stringify(byCity.data));
      const cityIds = byCity.data.items.map((s) => s.id);
      assert.ok(cityIds.includes(svcOnsite.id), "area city matches");
      assert.ok(cityIds.includes(svcLegacy.id), "legacy locationCity matches");

      const byDistrict = await req(base, "GET", "/api/services?district=mirpur&limit=50");
      assert.equal(byDistrict.status, 200);
      const districtIds = byDistrict.data.items.map((s) => s.id);
      assert.ok(districtIds.includes(svcOnsite.id), "district equals (case-insensitive) matches");
      assert.ok(!districtIds.includes(svcLegacy.id), "legacy-only service has no district area");

      const near = await req(base, "GET", "/api/services?lat=23.8223&lng=90.3654&radiusKm=10&limit=50");
      assert.equal(near.status, 200, JSON.stringify(near.data));
      assert.ok(near.data.items.some((s) => s.id === svcOnsite.id), "coords inside area radius match");

      const far = await req(base, "GET", "/api/services?lat=24.8949&lng=91.8687&radiusKm=10&limit=50");
      assert.equal(far.status, 200);
      assert.ok(!far.data.items.some((s) => s.id === svcOnsite.id), "far coords excluded by radius");

      const unpaired = await req(base, "GET", "/api/services?lat=23.8223");
      assert.equal(unpaired.status, 400, "lat without lng rejected");

      const detail = await req(base, "GET", `/api/services/${svcOnsite.slug}`);
      assert.equal(detail.status, 200);
      assert.equal(detail.data.areas.length, 1, "service detail exposes coverage areas");
      assert.equal(detail.data.areas[0].city, "Dhaka");
      assert.equal(detail.data.areas[0].district, "Mirpur");
    });

    await test("LOC-01 create: freelancer creates on-site service with structured areas only, admin approves, public detail shows areas", async () => {
      const created = await req(base, "POST", "/api/services", { token: freeBTok, body: { title: "Created Onsite P4", description: "Created onsite service description long enough", categoryId: category.id, type: "PHYSICAL", deliveryMode: "ONSITE", priceCents: 15000, currency: "BDT", deliveryTimeDays: 3, areas: [{ city: "Chattogram", district: "Agrabad", latitude: 22.3569, longitude: 91.7832, radiusKm: 15 }] } });
      assert.ok([200, 201].includes(created.status), JSON.stringify(created.data));
      assert.equal(created.data.areas.length, 1, "create response includes areas");
      assert.equal(created.data.areas[0].city, "Chattogram");

      const invalidArea = await req(base, "POST", "/api/services", { token: freeBTok, body: { title: "Bad Area P4 Service", description: "Bad area service description long enough here", categoryId: category.id, type: "PHYSICAL", deliveryMode: "ONSITE", priceCents: 15000, currency: "BDT", deliveryTimeDays: 3, areas: [{ latitude: 22.35 }] } });
      assert.equal(invalidArea.status, 400, "longitude missing with latitude rejected");

      const approved = await req(base, "PATCH", `/api/admin/services/${created.data.id}/approve`, { token: adminTok });
      assert.ok([200, 201].includes(approved.status), JSON.stringify(approved.data));
      const pub = await req(base, "GET", `/api/services/${created.data.slug}`);
      assert.equal(pub.status, 200);
      assert.equal(pub.data.areas[0].district, "Agrabad");
    });

    await test("LOC-01 marketplace booking: structured areas require+match location, legacy fallback, remote untouched, partial coords rejected", async () => {
      const book = (serviceId, startTime, extra = {}) => req(base, "POST", "/api/bookings", { token: custATok, body: { serviceId, date: bookingDate, startTime, timezone: "UTC", ...extra } });

      assert.equal((await book(svcOnsite.id, "10:00")).status, 400, "no customer location blocked");
      assert.equal((await book(svcOnsite.id, "10:00", { customerCity: "Sylhet" })).status, 400, "outside structured area blocked");
      assert.equal((await book(svcOnsite.id, "10:00", { customerLatitude: 23.8223 })).status, 400, "partial coords blocked");
      assert.equal((await book(svcOnsite.id, "10:00", { customerLatitude: 24.8949, customerLongitude: 91.8687 })).status, 400, "far coords outside radius blocked");

      const byCity = await book(svcOnsite.id, "10:00", { customerCity: "dhaka", customerDistrict: "Mirpur" });
      assert.ok([200, 201].includes(byCity.status), JSON.stringify(byCity.data));
      assert.equal((byCity.data.customerCity ?? "").toLowerCase(), "dhaka", "customerCity snapshot stored");
      assert.equal(byCity.data.customerDistrict, "Mirpur");

      const byCoords = await book(svcOnsite.id, "11:00", { customerLatitude: 23.83, customerLongitude: 90.37 });
      assert.ok([200, 201].includes(byCoords.status), JSON.stringify(byCoords.data));

      // Legacy free-text city fallback (no structured areas).
      assert.equal((await book(svcLegacy.id, "12:00")).status, 400, "legacy city present but no customer location blocked");
      assert.equal((await book(svcLegacy.id, "12:00", { customerCity: "Khulna" })).status, 400, "legacy city mismatch blocked");
      const legacyOk = await book(svcLegacy.id, "12:00", { customerCity: "Dhaka" });
      assert.ok([200, 201].includes(legacyOk.status), JSON.stringify(legacyOk.data));

      // Remote services are unaffected by coverage rules.
      const remote = await book(svcRemote.id, "13:00");
      assert.ok([200, 201].includes(remote.status), JSON.stringify(remote.data));
    });

    await test("LOC-01 appointment booking: in-person coverage enforced+stored, online untouched", async () => {
      const bookAppt = (serviceId, startAt, extra = {}) => req(base, "POST", "/api/appointments", { token: custATok, body: { serviceId, startAt, ...extra } });
      const t10 = `${bookingDate}T10:00:00.000Z`; const t11 = `${bookingDate}T11:00:00.000Z`;

      assert.equal((await bookAppt(apptInPerson.id, t10)).status, 400, "in-person without location blocked");
      assert.equal((await bookAppt(apptInPerson.id, t10, { customerCity: "Sylhet" })).status, 400, "in-person outside area blocked");

      const ok = await bookAppt(apptInPerson.id, t10, { customerCity: "Dhaka", customerDistrict: "Mirpur" });
      assert.ok([200, 201].includes(ok.status), JSON.stringify(ok.data));
      assert.equal(ok.data.mode, "IN_PERSON");
      assert.equal(ok.data.customerCity, "Dhaka", "appointment customerCity snapshot stored");
      assert.equal(ok.data.locationSnapshot, "Mirpur studio", "legacy provider label snapshot preserved");

      const online = await bookAppt(apptOnline.id, t11);
      assert.ok([200, 201].includes(online.status), JSON.stringify(online.data));
      assert.equal(online.data.mode, "ONLINE");
    });

    console.log("phase4-workflows integration tests passed");
  } finally {
    await app.close();
    await p.$disconnect();
    const admin = new PrismaClient({ datasources: { db: { url: baseUrl } } });
    await admin.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await admin.$disconnect();
  }
}

main().catch(async (e) => { console.error(e); process.exit(1); });
