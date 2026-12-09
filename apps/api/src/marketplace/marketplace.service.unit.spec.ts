import { strict as assert } from "node:assert";
import test from "node:test";
import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from "@nestjs/common";
import { ServiceStatus, UserRole } from "@skillbridge/prisma";
import { MarketplaceService } from "./marketplace.service";

type Category = { id: string; name: string; slug: string; description: string | null; createdAt: Date; updatedAt: Date };
type ServiceRow = {
  id: string; title: string; slug: string; description: string; categoryId: string; ownerId: string;
  type: "DIGITAL" | "PHYSICAL"; deliveryMode: "REMOTE" | "ONSITE" | "HYBRID"; status: ServiceStatus; isActive: boolean;
  priceCents: number; currency: string; deliveryTimeDays: number; locationCity: string | null; locationCountry: string | null; locationNotes: string | null;
  createdAt: Date; updatedAt: Date;
};
type ImageRow = { id: string; serviceId: string; url: string; altText: string | null; sortOrder: number; createdAt: Date };
type UserRow = { id: string; name: string | null; role: UserRole; email: string };

class FakePrisma {
  public categories: Category[] = [
    { id: "cat-1", name: "Web Development", slug: "web-development", description: null, createdAt: new Date("2026-01-01"), updatedAt: new Date("2026-01-01") },
  ];
  public users: UserRow[] = [
    { id: "freelancer-1", name: "Free One", role: UserRole.FREELANCER, email: "f1@example.com" },
    { id: "freelancer-2", name: "Free Two", role: UserRole.FREELANCER, email: "f2@example.com" },
    { id: "admin-1", name: "Admin", role: UserRole.ADMIN, email: "a@example.com" },
  ];
  public services: ServiceRow[] = [];
  public images: ImageRow[] = [];
  public bookings: Array<{ id: string; serviceId: string }> = [];
  public failDeleteWithP2003 = false;
  private idSeq = 1;

  public booking = {
    count: async ({ where }: { where: { serviceId: string } }) => this.bookings.filter((b) => b.serviceId === where.serviceId).length,
  };

  public serviceCategory = {
    findMany: async () => [...this.categories].sort((a, b) => a.name.localeCompare(b.name)),
    findUnique: async (args: { where: { id?: string; slug?: string }; select?: unknown }) => {
      const row = this.categories.find((c) => c.id === args.where.id || c.slug === args.where.slug) ?? null;
      if (!row) return null;
      if (args.select) return { ...row, _count: { services: this.services.filter((s) => s.categoryId === row.id).length } };
      return row;
    },
    delete: async ({ where }: { where: { id: string } }) => {
      const idx = this.categories.findIndex((c) => c.id === where.id);
      if (idx < 0) throw new Error("not found");
      const [row] = this.categories.splice(idx, 1);
      return row;
    },
    create: async ({ data }: { data: { name: string; slug: string; description: string | null } }) => {
      const row: Category = { id: `cat-${++this.idSeq}`, ...data, createdAt: new Date(), updatedAt: new Date() };
      this.categories.push(row); return row;
    },
  };

  public service = {
    findMany: async (args: { where?: Record<string, unknown>; orderBy?: Array<Record<string, string>>; skip?: number; take?: number; include?: unknown }) => {
      const filtered = this.filterServices(args.where).sort((a, b) => this.sortRows(a, b, args.orderBy));
      const limited = filtered.slice(args.skip ?? 0, (args.skip ?? 0) + (args.take ?? 20));
      return limited.map((s) => this.hydrate(s));
    },
    findFirst: async (args: { where?: Record<string, unknown>; include?: unknown }) => {
      const row = this.filterServices(args.where)[0];
      return row ? this.hydrate(row) : null;
    },
    findUnique: async (args: { where: { id?: string; slug?: string }; include?: unknown; select?: unknown }) => {
      const row = this.services.find((s) => s.id === args.where.id || s.slug === args.where.slug) ?? null;
      if (!row) return null;
      if (args.select) return { id: row.id };
      return this.hydrate(row);
    },
    count: async (args: { where?: Record<string, unknown> }) => this.filterServices(args.where).length,
    create: async (args: { data: Record<string, unknown>; include?: unknown }) => {
      const row: ServiceRow = {
        id: `svc-${++this.idSeq}`,
        title: args.data.title as string,
        slug: args.data.slug as string,
        description: args.data.description as string,
        categoryId: args.data.categoryId as string,
        ownerId: args.data.ownerId as string,
        type: args.data.type as ServiceRow["type"],
        deliveryMode: args.data.deliveryMode as ServiceRow["deliveryMode"],
        status: args.data.status as ServiceStatus,
        isActive: (args.data.isActive as boolean) ?? true,
        priceCents: args.data.priceCents as number,
        currency: (args.data.currency as string) ?? "BDT",
        deliveryTimeDays: args.data.deliveryTimeDays as number,
        locationCity: (args.data.locationCity as string | null) ?? null,
        locationCountry: (args.data.locationCountry as string | null) ?? null,
        locationNotes: (args.data.locationNotes as string | null) ?? null,
        createdAt: new Date("2026-01-01T00:00:00.000Z"),
        updatedAt: new Date("2026-01-01T00:00:00.000Z"),
      };
      this.services.push(row);
      const imagesData = (args.data.images as { create?: Array<{ url: string; altText: string | null; sortOrder: number }> } | undefined)?.create ?? [];
      for (const img of imagesData) {
        this.images.push({ id: `img-${++this.idSeq}`, serviceId: row.id, url: img.url, altText: img.altText, sortOrder: img.sortOrder, createdAt: new Date() });
      }
      return this.hydrate(row);
    },
    update: async (args: { where: { id: string }; data: Record<string, unknown>; include?: unknown }) => {
      const row = this.services.find((s) => s.id === args.where.id);
      if (!row) throw new Error("not found");
      for (const [k, v] of Object.entries(args.data)) {
        if (k === "images") continue;
        (row as unknown as Record<string, unknown>)[k] = v;
      }
      row.updatedAt = new Date("2026-01-02T00:00:00.000Z");
      const createImages = (args.data.images as { create?: Array<{ url: string; altText: string | null; sortOrder: number }> } | undefined)?.create;
      if (createImages) {
        for (const img of createImages) this.images.push({ id: `img-${++this.idSeq}`, serviceId: row.id, url: img.url, altText: img.altText, sortOrder: img.sortOrder, createdAt: new Date() });
      }
      return this.hydrate(row);
    },
    delete: async ({ where }: { where: { id: string } }) => {
      if (this.failDeleteWithP2003) {
        const { Prisma } = await import("@skillbridge/prisma");
        throw new Prisma.PrismaClientKnownRequestError("Foreign key constraint failed", { code: "P2003", clientVersion: "test" });
      }
      const idx = this.services.findIndex((s) => s.id === where.id);
      if (idx < 0) throw new Error("not found");
      const [row] = this.services.splice(idx, 1);
      this.images = this.images.filter((i) => i.serviceId !== row.id);
      return row;
    },
  };

  public serviceImage = {
    deleteMany: async ({ where }: { where: { serviceId: string } }) => {
      const before = this.images.length;
      this.images = this.images.filter((i) => i.serviceId !== where.serviceId);
      return { count: before - this.images.length };
    },
  };

  public async $transaction<T>(arg: ((tx: FakePrisma) => Promise<T>) | Array<Promise<unknown>>): Promise<T> {
    if (Array.isArray(arg)) return Promise.all(arg) as Promise<T>;
    const servicesSnap = this.services.map((s) => ({ ...s }));
    const categoriesSnap = this.categories.map((c) => ({ ...c }));
    const imagesSnap = this.images.map((i) => ({ ...i }));
    try {
      return await arg(this);
    } catch (e) {
      this.services = servicesSnap;
      this.categories = categoriesSnap;
      this.images = imagesSnap;
      throw e;
    }
  }

  private hydrate(row: ServiceRow) {
    const category = this.categories.find((c) => c.id === row.categoryId);
    const owner = this.users.find((u) => u.id === row.ownerId);
    const images = this.images.filter((i) => i.serviceId === row.id).sort((a, b) => a.sortOrder - b.sortOrder);
    return { ...row, category, owner: owner ? { id: owner.id, name: owner.name, role: owner.role } : null, images };
  }

  private filterServices(where: Record<string, unknown> | undefined): ServiceRow[] {
    if (!where) return [...this.services];
    return this.services.filter((s) => {
      for (const [key, value] of Object.entries(where)) {
        if (key === "OR" && Array.isArray(value)) {
          const ok = (value as Array<Record<string, unknown>>).some((cond) => this.matchesCond(s, cond));
          if (!ok) return false;
          continue;
        }
        if (key === "category") continue; // handled via categoryId in tests
        if (!this.matchesCond(s, { [key]: value })) return false;
      }
      // category slug filter
      const catFilter = (where.category as { is?: { slug?: string } } | undefined)?.is?.slug;
      if (catFilter) {
        const cat = this.categories.find((c) => c.id === s.categoryId);
        if (cat?.slug !== catFilter) return false;
      }
      return true;
    });
  }

  private matchesCond(s: ServiceRow, cond: Record<string, unknown>): boolean {
    for (const [key, value] of Object.entries(cond)) {
      if (key === "title" || key === "description") {
        const v = value as { contains: string; mode?: string };
        const hay = (s[key] ?? "").toLowerCase();
        if (!hay.includes(v.contains.toLowerCase())) return false;
        continue;
      }
      if (key === "locationCity") {
        const v = value as { contains: string; mode?: string };
        if (!(s.locationCity ?? "").toLowerCase().includes(v.contains.toLowerCase())) return false;
        continue;
      }
      if (key === "priceCents") {
        const v = value as { gte?: number; lte?: number };
        if (v.gte !== undefined && s.priceCents < v.gte) return false;
        if (v.lte !== undefined && s.priceCents > v.lte) return false;
        continue;
      }
      if ((s as unknown as Record<string, unknown>)[key] !== value) return false;
    }
    return true;
  }

  private sortRows(a: ServiceRow, b: ServiceRow, orderBy: Array<Record<string, string>> | undefined): number {
    for (const order of orderBy ?? [{ createdAt: "desc" }]) {
      const [key, dir] = Object.entries(order)[0];
      const av = (a as unknown as Record<string, unknown>)[key] as string | number | Date;
      const bv = (b as unknown as Record<string, unknown>)[key] as string | number | Date;
      if (av === bv) continue;
      const cmp = av > bv ? 1 : -1;
      return dir === "asc" ? cmp : -cmp;
    }
    return 0;
  }
}

type AuditCall = { actorId: string; action: string; entityType: string; entityId: string; summary: string; metadata?: Record<string, unknown> | null };

function makeService() {
  const prisma = new FakePrisma();
  const audit = {
    logs: [] as AuditCall[],
    failNext: false,
    log: async (_tx: unknown, input: AuditCall) => {
      if (audit.failNext) { audit.failNext = false; throw new Error("audit down"); }
      audit.logs.push(input);
      return input;
    },
  };
  const service = new MarketplaceService(prisma as unknown as ConstructorParameters<typeof MarketplaceService>[0], audit as never);
  return { prisma, service, audit };
}

const ADMIN = { id: "admin-1" };

async function createApproved(_prisma: FakePrisma, svc: MarketplaceService, overrides: Partial<{ title: string; priceCents: number; city: string; type: "DIGITAL" | "PHYSICAL"; deliveryMode: "REMOTE" | "ONSITE" | "HYBRID" }> = {}) {
  const created = await svc.createService({ id: "freelancer-1", role: UserRole.FREELANCER }, {
    title: overrides.title ?? "Professional website design service",
    description: "A detailed service description that is long enough to pass validation.",
    categoryId: "cat-1",
    type: overrides.type ?? "DIGITAL",
    deliveryMode: overrides.deliveryMode ?? "REMOTE",
    priceCents: overrides.priceCents ?? 50000,
    currency: "BDT",
    deliveryTimeDays: 5,
    locationCity: overrides.city,
  } as never);
  await svc.approveService({ id: "admin-1" }, created.id);
  return created;
}

void test("only freelancers can create services", async () => {
  const { service } = makeService();
  await assert.rejects(() => service.createService({ id: "admin-1", role: UserRole.ADMIN }, {
    title: "Valid service title",
    description: "A detailed service description that is long enough to pass validation.",
    categoryId: "cat-1",
    type: "DIGITAL",
    deliveryMode: "REMOTE",
    priceCents: 1000,
    currency: "BDT",
    deliveryTimeDays: 3,
  } as never), ForbiddenException);
});

void test("service creation enforces category and location rules", async () => {
  const { service } = makeService();
  await assert.rejects(() => service.createService({ id: "freelancer-1", role: UserRole.FREELANCER }, {
    title: "Bad category service",
    description: "A detailed service description that is long enough to pass validation.",
    categoryId: "missing",
    type: "DIGITAL",
    deliveryMode: "REMOTE",
    priceCents: 1000,
    currency: "BDT",
    deliveryTimeDays: 3,
  } as never), BadRequestException);

  await assert.rejects(() => service.createService({ id: "freelancer-1", role: UserRole.FREELANCER }, {
    title: "Physical service without location",
    description: "A detailed service description that is long enough to pass validation.",
    categoryId: "cat-1",
    type: "PHYSICAL",
    deliveryMode: "ONSITE",
    priceCents: 1000,
    currency: "BDT",
    deliveryTimeDays: 3,
  } as never), BadRequestException);
});

void test("ownership is enforced for update/delete", async () => {
  const { prisma, service } = makeService();
  const created = await service.createService({ id: "freelancer-1", role: UserRole.FREELANCER }, {
    title: "Owner protected service",
    description: "A detailed service description that is long enough to pass validation.",
    categoryId: "cat-1",
    type: "DIGITAL",
    deliveryMode: "REMOTE",
    priceCents: 1000,
    currency: "BDT",
    deliveryTimeDays: 3,
  } as never);

  await assert.rejects(() => service.updateService({ id: "freelancer-2", role: UserRole.FREELANCER }, created.id, { title: "Hacked" } as never), ForbiddenException);
  await assert.rejects(() => service.deleteService({ id: "freelancer-2", role: UserRole.FREELANCER }, created.id), ForbiddenException);
  assert.equal(prisma.services.length, 1);
});

void test("public visibility only shows approved active services", async () => {
  const { service } = makeService();
  const pending = await service.createService({ id: "freelancer-1", role: UserRole.FREELANCER }, {
    title: "Pending service listing",
    description: "A detailed service description that is long enough to pass validation.",
    categoryId: "cat-1",
    type: "DIGITAL",
    deliveryMode: "REMOTE",
    priceCents: 1000,
    currency: "BDT",
    deliveryTimeDays: 3,
  } as never);

  const before = await service.listPublicServices({ page: 1, limit: 20, sort: "newest" } as never);
  assert.equal(before.items.length, 0);
  await assert.rejects(() => service.getPublicServiceBySlug(pending.slug), NotFoundException);

  await service.approveService(ADMIN, pending.id);
  const after = await service.listPublicServices({ page: 1, limit: 20, sort: "newest" } as never);
  assert.equal(after.items.length, 1);
  assert.equal(after.items[0].status, ServiceStatus.APPROVED);
});

void test("admin approve/reject updates status", async () => {
  const { service } = makeService();
  const created = await service.createService({ id: "freelancer-1", role: UserRole.FREELANCER }, {
    title: "Moderated service listing",
    description: "A detailed service description that is long enough to pass validation.",
    categoryId: "cat-1",
    type: "DIGITAL",
    deliveryMode: "REMOTE",
    priceCents: 1000,
    currency: "BDT",
    deliveryTimeDays: 3,
  } as never);

  const rejected = await service.rejectService(ADMIN, created.id);
  assert.equal(rejected.status, ServiceStatus.REJECTED);
  const approved = await service.approveService(ADMIN, created.id);
  assert.equal(approved.status, ServiceStatus.APPROVED);
});

void test("search filters and pagination work", async () => {
  const { prisma, service } = makeService();
  await createApproved(prisma, service, { title: "WordPress website build", priceCents: 10000, city: "Dhaka" });
  await createApproved(prisma, service, { title: "Logo design premium", priceCents: 30000, city: "Chittagong" });
  await createApproved(prisma, service, { title: "WordPress speed optimization", priceCents: 20000, city: "Dhaka" });

  const search = await service.listPublicServices({ q: "wordpress", page: 1, limit: 10, sort: "newest" } as never);
  assert.equal(search.meta.total, 2);

  const filtered = await service.listPublicServices({ city: "Dhaka", minPrice: 15000, page: 1, limit: 10, sort: "price_asc" } as never);
  assert.equal(filtered.meta.total, 1);
  assert.equal(filtered.items[0].title, "WordPress speed optimization");

  const paged = await service.listPublicServices({ page: 1, limit: 2, sort: "price_desc" } as never);
  assert.equal(paged.items.length, 2);
  assert.equal(paged.meta.total, 3);
  assert.equal(paged.meta.totalPages, 2);
  assert.equal(paged.items[0].priceCents, 30000);
});

async function createPending(svc: MarketplaceService, title: string) {
  return svc.createService({ id: "freelancer-1", role: UserRole.FREELANCER }, {
    title,
    description: "A detailed service description that is long enough to pass validation.",
    categoryId: "cat-1",
    type: "DIGITAL",
    deliveryMode: "REMOTE",
    priceCents: 1000,
    currency: "BDT",
    deliveryTimeDays: 3,
  } as never);
}

void test("F-1 hard delete with zero bookings removes the service", async () => {
  const { prisma, service } = makeService();
  const created = await createPending(service, "Deletable test service");
  await service.deleteService({ id: "freelancer-1", role: UserRole.FREELANCER }, created.id);
  assert.equal(prisma.services.some((s) => s.id === created.id), false);
});

void test("F-1 service with bookings is archived, not hard-deleted, and hidden publicly", async () => {
  const { prisma, service } = makeService();
  const created = await createPending(service, "Booked test service");
  await service.approveService(ADMIN, created.id);
  prisma.bookings.push({ id: "booking-1", serviceId: created.id });

  await service.deleteService({ id: "freelancer-1", role: UserRole.FREELANCER }, created.id);

  const row = prisma.services.find((s) => s.id === created.id);
  assert.ok(row, "service row must survive (archived, not deleted)");
  assert.equal(row.status, ServiceStatus.ARCHIVED);
  assert.equal(row.isActive, false);
  assert.equal(prisma.bookings.length, 1, "historical booking stays intact");

  const pub = await service.listPublicServices({ page: 1, limit: 20, sort: "newest" } as never);
  assert.equal(pub.items.some((s) => s.id === created.id), false);
  await assert.rejects(() => service.getPublicServiceBySlug(created.slug), NotFoundException);
});

void test("F-1 FK race on hard delete surfaces as 409, never an unhandled 500", async () => {
  const { prisma, service } = makeService();
  const created = await createPending(service, "Race condition service");
  prisma.failDeleteWithP2003 = true;
  await assert.rejects(
    () => service.deleteService({ id: "freelancer-1", role: UserRole.FREELANCER }, created.id),
    ConflictException,
  );
});

void test("F-2 approve writes exactly one audit event; repeat approve writes none", async () => {
  const { service, audit } = makeService();
  const created = await createPending(service, "Audit approve service");
  await service.approveService(ADMIN, created.id);
  assert.equal(audit.logs.length, 1);
  assert.equal(audit.logs[0].action, "SERVICE_APPROVED");
  assert.equal(audit.logs[0].actorId, "admin-1");
  assert.equal(audit.logs[0].entityType, "SERVICE");
  assert.equal(audit.logs[0].entityId, created.id);

  await service.approveService(ADMIN, created.id);
  assert.equal(audit.logs.length, 1, "idempotent re-approve must not duplicate the audit row");
});

void test("F-2 reject writes exactly one audit event", async () => {
  const { service, audit } = makeService();
  const created = await createPending(service, "Audit reject service");
  await service.rejectService(ADMIN, created.id);
  assert.equal(audit.logs.length, 1);
  assert.equal(audit.logs[0].action, "SERVICE_REJECTED");
  assert.equal(audit.logs[0].actorId, "admin-1");
});

void test("F-2 audit failure rolls back the approval mutation", async () => {
  const { prisma, service, audit } = makeService();
  const created = await createPending(service, "Rollback approve service");
  audit.failNext = true;
  await assert.rejects(() => service.approveService(ADMIN, created.id), /audit down/);
  const row = prisma.services.find((s) => s.id === created.id);
  assert.equal(row?.status, ServiceStatus.PENDING_APPROVAL, "status change must roll back with the failed audit write");
});

void test("F-2 category create/delete write audit events; guarded delete writes none", async () => {
  const { prisma, service, audit } = makeService();
  const created = await service.createCategory(ADMIN, { name: "Audit Category" });
  assert.equal(audit.logs.length, 1);
  assert.equal(audit.logs[0].action, "SERVICE_CATEGORY_CREATED");
  assert.equal(audit.logs[0].actorId, "admin-1");

  // Non-empty category (cat-1 has no services in this fake, so attach one first via a service)
  await createPending(service, "Category blocker service");
  await assert.rejects(() => service.deleteCategorySafely(ADMIN, "cat-1"), ConflictException);
  assert.equal(audit.logs.length, 1, "rejected delete must not audit");

  await service.deleteCategorySafely(ADMIN, created.id);
  assert.equal(audit.logs.length, 2);
  assert.equal(audit.logs[1].action, "SERVICE_CATEGORY_DELETED");
  assert.equal(prisma.categories.some((c) => c.id === created.id), false);
});
