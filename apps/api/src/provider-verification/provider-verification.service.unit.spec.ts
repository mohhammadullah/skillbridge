/* eslint-disable @typescript-eslint/no-explicit-any */
import { strict as assert } from "node:assert";
import test from "node:test";
import { BadRequestException, ConflictException, ForbiddenException } from "@nestjs/common";
import { Prisma, ProviderVerificationStatus, ProviderVerificationType, UserRole } from "@skillbridge/prisma";
import { ProviderVerificationService } from "./provider-verification.service";

type Row = { id: string; applicantId: string; type: ProviderVerificationType; status: ProviderVerificationStatus; fullName: string; businessName: string | null; professionalTitle: string | null; bio: string; experienceSummary: string; skills: string[]; serviceCategories: string[]; portfolioUrl: string | null; profileUrl: string | null; adminNote: string | null; rejectionReason: string | null; reviewedById: string | null; submittedAt: Date; reviewedAt: Date | null; createdAt: Date };

class FakePrisma {
  public rows: Row[] = [];
  public providerVerification = {
    findFirst: async ({ where }: any) => this.rows.find((r) => r.applicantId === where.applicantId && r.type === where.type && (where.status?.in as ProviderVerificationStatus[]).includes(r.status)) ?? null,
    create: async ({ data }: any) => { if (this.rows.some((r) => r.applicantId===data.applicantId && r.type===data.type && ["PENDING","UNDER_REVIEW","NEEDS_INFORMATION","APPROVED"].includes(r.status))) throw new Prisma.PrismaClientKnownRequestError("P2002",{code:"P2002",clientVersion:"test"} as any); const row: Row = { id:`v-${this.rows.length+1}`, createdAt:new Date(), reviewedAt:null, reviewedById:null, adminNote:null, rejectionReason:null, businessName:null, professionalTitle:null, portfolioUrl:null, profileUrl:null, ...data }; this.rows.push(row); return this.hydrate(row); },
    update: async ({ where, data }: any) => { const r=this.rows.find((x)=>x.id===where.id)!; Object.assign(r,data); return this.hydrate(r); },
    findUnique: async ({ where }: any) => { const r=this.rows.find((x)=>x.id===where.id); return r?this.hydrate(r):null; },
    findMany: async ({ where }: any) => this.rows.filter((r)=>!where?.applicantId || r.applicantId===where.applicantId).map((r)=>this.hydrate(r)),
    count: async () => this.rows.length,
  };
  public async $transaction<T>(fn: (tx: this) => Promise<T>): Promise<T> { return fn(this); }
  private hydrate(r: Row) { return { ...r, applicant: { id:r.applicantId, name:"U", email:"u@test.local", role:"FREELANCER" }, reviewedBy: r.reviewedById ? { id:r.reviewedById, name:"A", role:"ADMIN" } : null }; }
}

function make(){ const prisma=new FakePrisma(); const notifications={ create: async()=>({}) }; const audit={ log: async()=>({}) }; return { prisma, svc: new ProviderVerificationService(prisma as any, notifications as any, audit as any) }; }
const dto = { type: ProviderVerificationType.FREELANCER, fullName:"Jane Doe", bio:"I am an experienced provider.", experienceSummary:"5 years experience", skills:["design"], serviceCategories:["web"] };

void test("freelancer can submit application", async () => {
  const { svc } = make();
  const v = await svc.submit({ id:"u1", role: UserRole.FREELANCER }, dto as any);
  assert.equal(v.status, ProviderVerificationStatus.PENDING);
});

void test("duplicate active application is rejected", async () => {
  const { svc } = make();
  await svc.submit({ id:"u1", role: UserRole.FREELANCER }, dto as any);
  await assert.rejects(() => svc.submit({ id:"u1", role: UserRole.FREELANCER }, dto as any), ConflictException);
});

void test("admin review enforces role, transitions, and reason", async () => {
  const { svc } = make();
  const v = await svc.submit({ id:"u1", role: UserRole.FREELANCER }, dto as any);
  await assert.rejects(() => svc.adminReview({ id:"u2", role: UserRole.FREELANCER }, v.id, ProviderVerificationStatus.UNDER_REVIEW), ForbiddenException);
  await assert.rejects(() => svc.adminReview({ id:"admin-1", role: UserRole.ADMIN }, v.id, ProviderVerificationStatus.REJECTED), BadRequestException);
  const reviewing = await svc.adminReview({ id:"admin-1", role: UserRole.ADMIN }, v.id, ProviderVerificationStatus.UNDER_REVIEW, "Checking");
  assert.equal(reviewing.status, ProviderVerificationStatus.UNDER_REVIEW);
  const approved = await svc.adminReview({ id:"admin-1", role: UserRole.ADMIN }, v.id, ProviderVerificationStatus.APPROVED, "Looks good");
  assert.equal(approved.status, ProviderVerificationStatus.APPROVED);
  await assert.rejects(() => svc.adminReview({ id:"admin-1", role: UserRole.ADMIN }, v.id, ProviderVerificationStatus.REJECTED, "late"), ConflictException);
});

void test("needs information can be resubmitted", async () => {
  const { svc } = make();
  const v = await svc.submit({ id:"u1", role: UserRole.FREELANCER }, dto as any);
  await svc.adminReview({ id:"admin-1", role: UserRole.ADMIN }, v.id, ProviderVerificationStatus.NEEDS_INFORMATION, "Need more detail");
  const resubmitted = await svc.submit({ id:"u1", role: UserRole.FREELANCER }, { ...dto, bio: "Updated bio with enough details." } as any);
  assert.equal(resubmitted.id, v.id);
  assert.equal(resubmitted.status, ProviderVerificationStatus.PENDING);
});
