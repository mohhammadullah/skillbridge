/* eslint-disable @typescript-eslint/no-explicit-any */
import { strict as assert } from "node:assert";
import test from "node:test";
import { ForbiddenException, NotFoundException } from "@nestjs/common";
import { UserRole } from "@skillbridge/prisma";
import { ProjectsService } from "./projects.service";

class FakePrisma {
  public proposals = [
    {
      id: "pr1", freelancerId: "free-1", status: "PENDING",
      project: { id: "proj-1", title: "P", ownerId: "cust-1", status: "PUBLISHED", currency: "BDT" },
      freelancer: { id: "free-1", name: "Free", role: "FREELANCER" },
      contract: null,
    },
  ];
  public projectProposal = {
    findUnique: async ({ where }: any) => this.proposals.find((p) => p.id === where.id) ?? null,
  };
}

function make() {
  return new ProjectsService(new FakePrisma() as any, {} as any, {} as any);
}

void test("getProposalById allows the proposing freelancer", async () => {
  const svc = make();
  const p: any = await svc.getProposalById({ id: "free-1", role: UserRole.FREELANCER } as any, "pr1");
  assert.equal(p.id, "pr1");
});

void test("getProposalById allows the project owner and admins", async () => {
  const svc = make();
  assert.equal(((await svc.getProposalById({ id: "cust-1", role: UserRole.CUSTOMER } as any, "pr1")) as any).id, "pr1");
  assert.equal(((await svc.getProposalById({ id: "admin-1", role: UserRole.ADMIN } as any, "pr1")) as any).id, "pr1");
});

void test("getProposalById denies outsiders and 404s unknown ids", async () => {
  const svc = make();
  await assert.rejects(() => svc.getProposalById({ id: "other", role: UserRole.CUSTOMER } as any, "pr1"), ForbiddenException);
  await assert.rejects(() => svc.getProposalById({ id: "free-1", role: UserRole.FREELANCER } as any, "missing"), NotFoundException);
});
