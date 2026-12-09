import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { test, expect, type Page } from "@playwright/test";

const PASSWORD = process.env.E2E_TEST_PASSWORD || "E2e!SkillBridge123";
const API_BASE = process.env.PLAYWRIGHT_API_URL || "http://127.0.0.1:4000";

function findRepoRoot(): string {
  const candidates = [process.cwd(), path.resolve(process.cwd(), "..", "..")];
  for (const c of candidates) {
    if (fs.existsSync(path.join(c, "apps", "web", "e2e", "project-contract-fixture.mjs"))) return c;
  }
  return candidates[1];
}

const repoRoot = findRepoRoot();
const fixturePath = path.join(repoRoot, "apps", "web", "e2e", "project-contract-fixture.mjs");

interface FixtureManifest {
  ok: boolean;
  dbHost: string;
  dbName: string;
  customerEmail: string;
  customerId: string;
  freelancerEmail: string;
  freelancerId: string;
  otherFreelancerEmail: string;
  unrelatedEmail: string;
  projectTitle: string;
  budgetMinCents: number;
  budgetMaxCents: number;
  proposedAmountCents: number;
  proposedDurationDays: number;
  coverLetter: string;
}

function runFixture(tag: string, args: string[]): Record<string, unknown> {
  let stdout = "";
  try {
    stdout = execFileSync("node", [fixturePath, ...args], { cwd: repoRoot, encoding: "utf8", timeout: 120_000 });
  } catch (e) {
    const err = e as { stderr?: Buffer | string; stdout?: Buffer | string; message?: string };
    throw new Error(`project-contract fixture ${args.join(" ")} failed: ${String(err.stderr ?? err.stdout ?? err.message ?? e)}`);
  }
  const line = stdout.split(/\r?\n/).find((l) => l.startsWith(`${tag}:`));
  if (!line) throw new Error(`project-contract fixture ${args.join(" ")} produced no ${tag} line. stdout: ${stdout}`);
  return JSON.parse(line.slice(tag.length + 1)) as Record<string, unknown>;
}

function verifyDb(args: string[]): Record<string, unknown> {
  const evidence = runFixture("VERIFY_JSON", ["verify", ...args]);
  console.log(`DB_EVIDENCE ${args.join(" ")} ${JSON.stringify(evidence)}`);
  return evidence;
}

async function login(page: Page, email: string) {
  await page.goto("/login", { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(/\/dashboard/, { timeout: 20000 });
}

async function logout(page: Page) {
  try {
    const menuBtn = page.locator("button", { hasText: /Customer|Freelancer|Admin/ }).first();
    await menuBtn.click({ timeout: 5000 });
    await page.getByRole("menuitem", { name: "Logout" }).click({ timeout: 5000 });
    await page.waitForURL(/\/login/, { timeout: 15000 });
  } catch {
    await page.context().clearCookies();
    await page.goto("/login", { waitUntil: "domcontentloaded" });
  }
}

test.describe.serial("workflow project/proposal/contract (deterministic fixture, real browser)", () => {
  let manifest: FixtureManifest;
  let projectId = "";
  let proposalId = "";
  let contractId = "";

  test.beforeAll(async () => {
    const m = runFixture("FIXTURE_JSON", ["setup"]);
    manifest = m as unknown as FixtureManifest;
    console.log(`FIXTURE_EVIDENCE ${JSON.stringify(manifest)}`);
    expect(manifest.ok).toBeTruthy();
    expect(manifest.dbHost).toMatch(/localhost|127\.0\.0\.1/);
  });

  test.afterAll(async () => {
    if (contractId) {
      try {
        const ev = verifyDb(["contract", contractId]);
        console.log(`FINAL_DB_CONTRACT_STATUS ${String(ev.status)} paymentCount=${String(ev.paymentCount)}`);
        expect(ev.paymentCount).toBe(0);
      } catch (e) {
        console.log(`FINAL_DB_VERIFY_FAILED ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    const cleanup = runFixture("CLEANUP_JSON", ["cleanup"]);
    console.log(`CLEANUP_EVIDENCE ${JSON.stringify(cleanup)}`);
    expect(cleanup.ok).toBeTruthy();
    expect(cleanup.remainingFixtureProjects).toBe(0);
  });

  test("prerequisites: fixture project is not publicly listed before creation", async ({ request }) => {
    const res = await request.get(`${API_BASE}/api/projects?q=${encodeURIComponent(manifest.projectTitle)}`);
    expect(res.status()).toBe(200);
    const data = (await res.json()) as { items: unknown[] };
    expect(data.items).toHaveLength(0);
  });

  test("customer publishes project, freelancer proposes, acceptance creates contract, both parties accept (real browser)", async ({ page, request }, testInfo) => {
    test.setTimeout(300_000);

    // ---- Customer: create project draft through the real form ----
    await login(page, manifest.customerEmail);
    await page.goto("/dashboard/client/projects/new", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("heading", { name: "Create project" })).toBeVisible({ timeout: 15000 });
    await page.getByPlaceholder("Project title").fill(manifest.projectTitle);
    await page.getByPlaceholder("Describe the work, scope, and expectations").fill(
      "Deterministic synthetic project for the Phase 15A.3 project proposal contract browser E2E verification.",
    );
    await page.getByPlaceholder("e.g. React, Node.js").fill("React, Node.js");
    await page.getByPlaceholder("e.g. 50000").fill(String(manifest.budgetMinCents));
    await page.getByPlaceholder("e.g. 100000").fill(String(manifest.budgetMaxCents));
    await page.getByPlaceholder("e.g. 14").fill("14");

    const createPromise = page.waitForResponse(
      (r) => r.url().includes("/api/projects") && r.request().method() === "POST",
      { timeout: 20000 },
    );
    await page.getByRole("button", { name: "Create draft" }).click();
    const createRes = await createPromise;
    console.log(`PROJECT_CREATE_HTTP status=${createRes.status()}`);
    expect(createRes.status()).toBe(201);
    const created = (await createRes.json()) as { id: string; status: string };
    projectId = created.id;
    expect(projectId).toBeTruthy();
    expect(created.status).toBe("DRAFT");

    // Manage page (fixed owner-list load) shows the DRAFT project with Publish action.
    await page.waitForURL(new RegExp(`/dashboard/client/projects/${projectId}$`), { timeout: 20000 });
    await expect(page.getByText(manifest.projectTitle).first()).toBeVisible({ timeout: 15000 });
    await expect(page.getByText("DRAFT")).toBeVisible();
    const draftEv = verifyDb(["project", projectId]);
    expect(draftEv.status).toBe("DRAFT");
    expect(draftEv.ownerIsFixtureCustomer).toBeTruthy();

    // DRAFT is not publicly visible.
    const draftPublic = await request.get(`${API_BASE}/api/projects/${projectId}`);
    console.log(`PROJECT_DRAFT_PUBLIC_HTTP status=${draftPublic.status()}`);
    expect(draftPublic.status()).toBe(404);

    // ---- Customer: publish through the real UI ----
    const publishPromise = page.waitForResponse(
      (r) => r.url().includes(`/projects/${projectId}/publish`) && r.request().method() === "POST",
      { timeout: 20000 },
    );
    await page.getByRole("button", { name: "Publish" }).click();
    const publishRes = await publishPromise;
    console.log(`PROJECT_PUBLISH_HTTP status=${publishRes.status()}`);
    expect(publishRes.ok()).toBeTruthy();
    await expect(page.getByText("PUBLISHED")).toBeVisible({ timeout: 15000 });
    expect(verifyDb(["project", projectId]).status).toBe("PUBLISHED");
    await page.screenshot({ path: path.join(testInfo.outputDir, "project-published-customer.png"), fullPage: true });

    // ---- Freelancer: discover published project and submit proposal through real UI ----
    await logout(page);
    await login(page, manifest.freelancerEmail);
    await page.goto("/projects", { waitUntil: "domcontentloaded" });
    await page.getByPlaceholder("Search projects").fill(manifest.projectTitle);
    await page.getByRole("button", { name: "Search" }).click();
    await expect(page.getByText(manifest.projectTitle).first()).toBeVisible({ timeout: 15000 });
    await page.getByRole("link", { name: "View project" }).click();
    await page.waitForURL(new RegExp(`/projects/${projectId}$`), { timeout: 15000 });
    await expect(page.getByRole("heading", { name: manifest.projectTitle })).toBeVisible({ timeout: 15000 });

    const fillProposalForm = async () => {
      await page.getByPlaceholder("e.g. 500000").fill(String(manifest.proposedAmountCents));
      await page.getByPlaceholder("e.g. 14").fill(String(manifest.proposedDurationDays));
      await page.getByPlaceholder("Explain why you're a good fit (min 20 chars)").fill(manifest.coverLetter);
    };
    const submitPromise = page.waitForResponse(
      (r) => r.url().includes(`/projects/${projectId}/proposals`) && r.request().method() === "POST",
      { timeout: 20000 },
    );
    await fillProposalForm();
    await page.getByRole("button", { name: "Submit proposal" }).click();
    const submitRes = await submitPromise;
    console.log(`PROPOSAL_SUBMIT_HTTP status=${submitRes.status()}`);
    expect(submitRes.status()).toBe(201);
    const proposal = (await submitRes.json()) as { id: string; status: string };
    proposalId = proposal.id;
    expect(proposal.status).toBe("PENDING");
    await expect(page.getByText("Proposal submitted.")).toBeVisible({ timeout: 15000 });
    const propEv = verifyDb(["proposal", proposalId]);
    expect(propEv.status).toBe("PENDING");
    expect(propEv.freelancerIsFixtureFreelancer).toBeTruthy();
    expect(propEv.proposedAmountCents).toBe(manifest.proposedAmountCents);

    // Duplicate submission is rejected (409): the DB enforces one active proposal
    // per freelancer+project (service maps the unique violation to Conflict).
    const dupPromise = page.waitForResponse(
      (r) => r.url().includes(`/projects/${projectId}/proposals`) && r.request().method() === "POST",
      { timeout: 20000 },
    );
    await fillProposalForm();
    await page.getByRole("button", { name: "Submit proposal" }).click();
    const dupRes = await dupPromise;
    console.log(`PROPOSAL_DUPLICATE_HTTP status=${dupRes.status()}`);
    expect(dupRes.status()).toBe(409);
    await expect(page.getByText(/already have an active proposal/i)).toBeVisible({ timeout: 15000 });
    expect(verifyDb(["project", projectId]).proposalCount).toBe(1);

    // Freelancer sees own proposals.
    await page.goto("/dashboard/freelancer/proposals", { waitUntil: "domcontentloaded" });
    await expect(page.getByText(manifest.projectTitle).first()).toBeVisible({ timeout: 15000 });

    // Wrong-role negatives in freelancer context.
    const freeCreateProject = await page.request.post("/api/projects", {
      data: {
        title: "Freelancer Should Fail",
        description: "Role guard must reject freelancer project creation here.",
        requiredSkills: ["React"],
        budgetType: "FIXED",
        budgetMinCents: 100,
        budgetMaxCents: 200,
      },
    });
    console.log(`FREELANCER_CREATE_PROJECT_HTTP status=${freeCreateProject.status()}`);
    expect(freeCreateProject.status()).toBe(403);
    expect(verifyDb(["projects"]).fixtureProjectCount).toBe(1);

    // ---- Customer: review proposals, shortlist via UI, invalid re-shortlist ----
    await logout(page);
    await login(page, manifest.customerEmail);
    await page.goto(`/dashboard/client/projects/${projectId}`, { waitUntil: "domcontentloaded" });
    await expect(page.getByText(manifest.projectTitle).first()).toBeVisible({ timeout: 15000 });
    // Proposal card for the fixture freelancer (cover letter identifies it).
    const proposalCard = page.locator(`xpath=//p[contains(normalize-space(.),"${manifest.coverLetter.slice(0, 30)}")]/ancestor::div[.//button][1]`);
    await expect(proposalCard.first()).toBeVisible({ timeout: 15000 });

    const shortlistPromise = page.waitForResponse(
      (r) => r.url().includes(`/proposals/${proposalId}/shortlist`) && r.request().method() === "POST",
      { timeout: 20000 },
    );
    await proposalCard.first().getByRole("button", { name: "Shortlist" }).click();
    const shortlistRes = await shortlistPromise;
    console.log(`PROPOSAL_SHORTLIST_HTTP status=${shortlistRes.status()}`);
    expect(shortlistRes.ok()).toBeTruthy();
    await expect(proposalCard.first()).toContainText("SHORTLISTED", { timeout: 15000 });
    expect(verifyDb(["proposal", proposalId]).status).toBe("SHORTLISTED");

    // Invalid re-shortlist via UI button (always rendered): backend 409, state unchanged.
    await proposalCard.first().getByRole("button", { name: "Shortlist" }).click();
    await expect(page.getByText(/Only pending proposals can be shortlisted|Failed|Action failed/i).first()).toBeVisible({ timeout: 15000 });
    expect(verifyDb(["proposal", proposalId]).status).toBe("SHORTLISTED");

    // Customer cannot submit a proposal (role guard).
    const custProposal = await page.request.post(`/api/projects/${projectId}/proposals`, {
      data: { coverLetter: manifest.coverLetter, proposedAmountCents: manifest.proposedAmountCents },
    });
    console.log(`CUSTOMER_SUBMIT_PROPOSAL_HTTP status=${custProposal.status()}`);
    expect(custProposal.status()).toBe(403);

    // ---- Customer: accept proposal via UI -> contract created server-side ----
    const acceptPromise = page.waitForResponse(
      (r) => r.url().includes(`/proposals/${proposalId}/accept`) && r.request().method() === "POST",
      { timeout: 20000 },
    );
    await proposalCard.first().getByRole("button", { name: "Accept" }).click();
    const acceptRes = await acceptPromise;
    console.log(`PROPOSAL_ACCEPT_HTTP status=${acceptRes.status()}`);
    expect(acceptRes.ok()).toBeTruthy();
    const acceptBody = (await acceptRes.json()) as { proposal?: { status: string }; contract?: { id: string; status: string } };
    expect(acceptBody.proposal?.status).toBe("ACCEPTED");
    expect(acceptBody.contract?.id).toBeTruthy();
    contractId = acceptBody.contract!.id;
    expect(acceptBody.contract?.status).toBe("PENDING_ACCEPTANCE");

    const projAfterAccept = verifyDb(["project", projectId]);
    expect(projAfterAccept.status).toBe("AWARDED");
    expect(projAfterAccept.awardedAt).not.toBeNull();
    expect(verifyDb(["proposal", proposalId]).status).toBe("ACCEPTED");
    const contractEv = verifyDb(["contract", contractId]);
    expect(contractEv.status).toBe("PENDING_ACCEPTANCE");
    expect(contractEv.proposalId).toBe(proposalId);
    expect(contractEv.totalAmountCents).toBe(manifest.proposedAmountCents);
    expect(contractEv.customerIsFixtureCustomer).toBeTruthy();
    expect(contractEv.freelancerIsFixtureFreelancer).toBeTruthy();
    expect(contractEv.freelancerAcceptedAt).toBeNull();
    expect(contractEv.paymentCount).toBe(0);
    await page.screenshot({ path: path.join(testInfo.outputDir, "proposal-accepted-customer.png"), fullPage: true });

    // Invalid: re-accepting the already-accepted proposal -> 409, unchanged.
    const reAccept = await page.request.post(`/api/proposals/${proposalId}/accept`, { data: {} });
    console.log(`PROPOSAL_REACCEPT_HTTP status=${reAccept.status()}`);
    expect(reAccept.status()).toBe(409);
    expect(verifyDb(["proposal", proposalId]).status).toBe("ACCEPTED");

    // ---- Freelancer: contract list + detail, accept via UI (first acceptance) ----
    await logout(page);
    await login(page, manifest.freelancerEmail);
    await page.goto("/dashboard/freelancer/contracts", { waitUntil: "domcontentloaded" });
    await expect(page.getByText(`Project contract: ${manifest.projectTitle}`).first()).toBeVisible({ timeout: 15000 });
    await page.locator(`a[href$="${contractId}"]`).first().click();
    await page.waitForURL(new RegExp(`/contracts/${contractId}$`), { timeout: 15000 });
    await expect(page.getByRole("heading", { name: /Contract detail/i })).toBeVisible({ timeout: 15000 });

    const fAcceptPromise = page.waitForResponse(
      (r) => r.url().includes(`/contracts/${contractId}/accept`) && r.request().method() === "PATCH",
      { timeout: 20000 },
    );
    await page.getByRole("button", { name: "Accept contract" }).click();
    const fAcceptRes = await fAcceptPromise;
    console.log(`CONTRACT_FREELANCER_ACCEPT_HTTP status=${fAcceptRes.status()}`);
    expect(fAcceptRes.ok()).toBeTruthy();
    const afterF = verifyDb(["contract", contractId]);
    expect(afterF.status).toBe("PENDING_ACCEPTANCE");
    expect(afterF.freelancerAcceptedAt).not.toBeNull();
    expect(afterF.customerAcceptedAt).toBeNull();

    // ---- Customer: contract detail, accept via UI -> ACTIVE + Order created ----
    await logout(page);
    await login(page, manifest.customerEmail);
    await page.goto("/dashboard/customer/contracts", { waitUntil: "domcontentloaded" });
    await expect(page.getByText(`Project contract: ${manifest.projectTitle}`).first()).toBeVisible({ timeout: 15000 });
    await page.locator(`a[href$="${contractId}"]`).first().click();
    await page.waitForURL(new RegExp(`/contracts/${contractId}$`), { timeout: 15000 });
    await expect(page.getByText(/Freelancer accepted:/)).toBeVisible({ timeout: 15000 });

    const cAcceptPromise = page.waitForResponse(
      (r) => r.url().includes(`/contracts/${contractId}/accept`) && r.request().method() === "PATCH",
      { timeout: 20000 },
    );
    await page.getByRole("button", { name: "Accept contract" }).click();
    const cAcceptRes = await cAcceptPromise;
    console.log(`CONTRACT_CUSTOMER_ACCEPT_HTTP status=${cAcceptRes.status()}`);
    expect(cAcceptRes.ok()).toBeTruthy();
    await expect(page.getByText("ACTIVE")).toBeVisible({ timeout: 15000 });
    await expect(page.getByText(/Order created:/)).toBeVisible({ timeout: 15000 });
    const afterC = verifyDb(["contract", contractId]);
    expect(afterC.status).toBe("ACTIVE");
    expect(afterC.customerAcceptedAt).not.toBeNull();
    expect(afterC.activatedAt).not.toBeNull();
    expect(afterC.orderNumber).toBeTruthy();
    expect(afterC.orderStatus).toBe("CREATED");
    expect(afterC.paymentCount).toBe(0);
    await page.screenshot({ path: path.join(testInfo.outputDir, "contract-active-customer.png"), fullPage: true });

    // Invalid contract transitions on ACTIVE.
    const reAcceptC = await page.request.patch(`/api/contracts/${contractId}/accept`);
    console.log(`CONTRACT_REACCEPT_ACTIVE_HTTP status=${reAcceptC.status()}`);
    expect(reAcceptC.status()).toBe(409);
    const rejectActive = await page.request.patch(`/api/contracts/${contractId}/reject`);
    console.log(`CONTRACT_REJECT_ACTIVE_HTTP status=${rejectActive.status()}`);
    expect(rejectActive.status()).toBe(409);
    expect(verifyDb(["contract", contractId]).status).toBe("ACTIVE");

    // Invalid project payload (customer context): no new fixture project.
    const beforeInvalid = verifyDb(["projects"]).fixtureProjectCount;
    const invalidProject = await page.request.post("/api/projects", {
      data: { title: "ab", description: "short", requiredSkills: [], budgetType: "FIXED", budgetMinCents: 10, budgetMaxCents: 1 },
    });
    console.log(`PROJECT_INVALID_PAYLOAD_HTTP status=${invalidProject.status()}`);
    expect(invalidProject.status()).toBe(400);
    expect(verifyDb(["projects"]).fixtureProjectCount).toBe(beforeInvalid);

    // ---- Cross-user: other freelancer + unrelated user denied everywhere ----
    await logout(page);
    await login(page, manifest.otherFreelancerEmail);
    const otherContract = await page.request.get(`/api/contracts/${contractId}`);
    console.log(`OTHER_FREELANCER_GET_CONTRACT_HTTP status=${otherContract.status()}`);
    expect(otherContract.status()).toBe(403);
    const otherAccept = await page.request.patch(`/api/contracts/${contractId}/accept`);
    console.log(`OTHER_FREELANCER_ACCEPT_CONTRACT_HTTP status=${otherAccept.status()}`);
    expect(otherAccept.status()).toBe(403);
    const otherOwnerView = await page.request.get(`/api/projects/${projectId}/owner`);
    console.log(`OTHER_FREELANCER_OWNER_PROJECT_HTTP status=${otherOwnerView.status()}`);
    expect([401, 403, 404]).toContain(otherOwnerView.status());
    const freeAcceptProposal = await page.request.post(`/api/proposals/${proposalId}/accept`, { data: {} });
    console.log(`FREELANCER_ACCEPT_PROPOSAL_HTTP status=${freeAcceptProposal.status()}`);
    expect(freeAcceptProposal.status()).toBe(403);

    await logout(page);
    await login(page, manifest.unrelatedEmail);
    const unrelatedContract = await page.request.get(`/api/contracts/${contractId}`);
    console.log(`UNRELATED_GET_CONTRACT_HTTP status=${unrelatedContract.status()}`);
    expect(unrelatedContract.status()).toBe(403);
    await page.context().clearCookies();
    const anonContract = await page.request.get(`/api/contracts/${contractId}`);
    console.log(`ANON_GET_CONTRACT_HTTP status=${anonContract.status()}`);
    expect(anonContract.status()).toBe(401);

    expect(verifyDb(["contract", contractId]).status).toBe("ACTIVE");
    expect(verifyDb(["project", projectId]).status).toBe("AWARDED");

    // ---- Final freelancer view: ACTIVE contract + order alert ----
    await login(page, manifest.freelancerEmail);
    await page.goto(`/dashboard/freelancer/contracts/${contractId}`, { waitUntil: "domcontentloaded" });
    await expect(page.getByText("ACTIVE")).toBeVisible({ timeout: 15000 });
    await expect(page.getByText(/Order created:/)).toBeVisible({ timeout: 15000 });
    await page.screenshot({ path: path.join(testInfo.outputDir, "contract-active-freelancer.png"), fullPage: true });
  });
});
