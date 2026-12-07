/* eslint-disable @typescript-eslint/no-explicit-any */
import { strict as assert } from "node:assert";
import test from "node:test";
import { BadRequestException, ConflictException, ForbiddenException } from "@nestjs/common";
import { Prisma, ReportStatus, ReportTargetType, ReportReason, UserRole } from "@skillbridge/prisma";
import { ReportsService } from "./reports.service";

type Report = { id: string; reporterId: string; targetType: ReportTargetType; targetId: string; reason: ReportReason; description: string | null; status: ReportStatus; resolvedById: string | null; resolutionNote: string | null; resolvedAt: Date | null; createdAt: Date };

class FakePrisma {
  public users = [{ id: "u1" }, { id: "u2" }];
  public services = [{ id: "s1" }];
  public reviews = [{ id: "r1", reviewerId: "u2" }];
  public reports: Report[] = [];
  public user = { findUnique: async ({ where }: any) => this.users.find((u) => u.id === where.id) ?? null };
  public service = { findUnique: async ({ where }: any) => this.services.find((s) => s.id === where.id) ?? null };
  public review = { findUnique: async ({ where }: any) => this.reviews.find((r) => r.id === where.id) ?? null };
  public report = {
    findFirst: async ({ where }: any) => this.reports.find((r) => r.reporterId === where.reporterId && r.targetType === where.targetType && r.targetId === where.targetId && (where.status.in as any).includes(r.status)) ?? null,
    create: async ({ data }: any) => { if (this.reports.some((r) => r.reporterId===data.reporterId && r.targetType===data.targetType && r.targetId===data.targetId && ([ReportStatus.PENDING,ReportStatus.UNDER_REVIEW] as ReportStatus[]).includes(r.status))) { throw new Prisma.PrismaClientKnownRequestError("P2002", { code: "P2002", clientVersion: "test" } as any); } const row: Report = { id:`rep-${this.reports.length+1}`, createdAt:new Date(), updatedAt:new Date(), resolvedById:null, resolutionNote:null, resolvedAt:null, status:ReportStatus.PENDING, description:data.description ?? null, ...data }; this.reports.push(row); return this.hydrate(row); },
    findUnique: async ({ where }: any) => { const r=this.reports.find((x)=>x.id===where.id); return r?this.hydrate(r):null; },
    findMany: async () => this.reports.map((r)=>this.hydrate(r)),
    count: async () => this.reports.length,
    update: async ({ where, data }: any) => { const r=this.reports.find((x)=>x.id===where.id)!; Object.assign(r,data); return this.hydrate(r); },
  };
  public async $transaction<T>(fn: (tx: this) => Promise<T>): Promise<T> { return fn(this); }
  private hydrate(r: Report) { return { ...r, reporter: { id:r.reporterId, name:"U", role:"CUSTOMER" }, resolvedBy: r.resolvedById ? { id:r.resolvedById, name:"A", role:"ADMIN" } : null }; }
}
function make(){ const prisma=new FakePrisma(); const notifications={ create: async()=>({}) }; const audit={ log: async()=>({}) }; return { prisma, svc: new ReportsService(prisma as any, notifications as any, audit as any) }; }

void test("user can report another user/service/review", async () => {
  const { svc } = make();
  const r1 = await svc.create({ id: "u1", role: UserRole.CUSTOMER }, { targetType: ReportTargetType.USER, targetId: "u2", reason: ReportReason.SPAM });
  const r2 = await svc.create({ id: "u1", role: UserRole.CUSTOMER }, { targetType: ReportTargetType.SERVICE, targetId: "s1", reason: ReportReason.FRAUD });
  const r3 = await svc.create({ id: "u1", role: UserRole.CUSTOMER }, { targetType: ReportTargetType.REVIEW, targetId: "r1", reason: ReportReason.FAKE_REVIEW });
  assert.equal(r1.status, ReportStatus.PENDING);
  assert.equal(r2.targetType, ReportTargetType.SERVICE);
  assert.equal(r3.targetType, ReportTargetType.REVIEW);
});

void test("self-report and invalid target rejected", async () => {
  const { svc } = make();
  await assert.rejects(() => svc.create({ id: "u1", role: UserRole.CUSTOMER }, { targetType: ReportTargetType.USER, targetId: "u1", reason: ReportReason.SPAM }), BadRequestException);
  await assert.rejects(() => svc.create({ id: "u1", role: UserRole.CUSTOMER }, { targetType: ReportTargetType.SERVICE, targetId: "missing", reason: ReportReason.SPAM }));
});

void test("duplicate pending report rejected", async () => {
  const { svc } = make();
  await svc.create({ id: "u1", role: UserRole.CUSTOMER }, { targetType: ReportTargetType.USER, targetId: "u2", reason: ReportReason.SPAM });
  await assert.rejects(() => svc.create({ id: "u1", role: UserRole.CUSTOMER }, { targetType: ReportTargetType.USER, targetId: "u2", reason: ReportReason.HARASSMENT }), ConflictException);
});

void test("only admin can moderate and resolution note required", async () => {
  const { svc } = make();
  const r = await svc.create({ id: "u1", role: UserRole.CUSTOMER }, { targetType: ReportTargetType.USER, targetId: "u2", reason: ReportReason.SPAM });
  await assert.rejects(() => svc.moderate({ id: "u1", role: UserRole.CUSTOMER }, r.id, ReportStatus.RESOLVED, "note"), ForbiddenException);
  await assert.rejects(() => svc.moderate({ id: "admin-1", role: UserRole.ADMIN }, r.id, ReportStatus.RESOLVED), BadRequestException);
  const resolved = await svc.moderate({ id: "admin-1", role: UserRole.ADMIN }, r.id, ReportStatus.RESOLVED, "Handled");
  assert.equal(resolved.status, ReportStatus.RESOLVED);
});

void test("cross-user cannot read someone else's report", async () => {
  const { svc } = make();
  const r = await svc.create({ id: "u1", role: UserRole.CUSTOMER }, { targetType: ReportTargetType.USER, targetId: "u2", reason: ReportReason.SPAM });
  await assert.rejects(() => svc.getById({ id: "u2", role: UserRole.CUSTOMER }, r.id), ForbiddenException);
});
