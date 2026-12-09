import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { test, expect, type Page } from "@playwright/test";

const PASSWORD = process.env.E2E_TEST_PASSWORD || "E2e!SkillBridge123";
const API_BASE = process.env.PLAYWRIGHT_API_URL || "http://127.0.0.1:4000";

function findRepoRoot(): string {
  const candidates = [process.cwd(), path.resolve(process.cwd(), "..", "..")];
  for (const c of candidates) {
    if (fs.existsSync(path.join(c, "apps", "web", "e2e", "booking-fixture.mjs"))) return c;
  }
  return candidates[1];
}

const repoRoot = findRepoRoot();
const fixturePath = path.join(repoRoot, "apps", "web", "e2e", "booking-fixture.mjs");

interface FixtureManifest {
  ok: boolean;
  dbHost: string;
  dbName: string;
  customerEmail: string;
  customerId: string;
  freelancerEmail: string;
  freelancerId: string;
  outsiderEmail: string;
  outsiderId: string;
  serviceId: string;
  serviceSlug: string;
  serviceCreated: boolean;
  timezone: string;
  testDate: string;
  firstSlot: { startAt: string; endAt: string };
  slotCount: number;
}

interface BookingEvidence {
  ok: boolean;
  bookingId: string;
  status: string;
  serviceSlug: string;
  customerEmail: string;
  freelancerEmail: string;
  customerIsFixtureCustomer: boolean;
  freelancerIsFixtureFreelancer: boolean;
  startAt: string;
  endAt: string;
  timezone: string;
}

function runFixture(tag: string, mode: string, arg?: string): Record<string, unknown> {
  let stdout = "";
  try {
    stdout = execFileSync("node", [fixturePath, mode, ...(arg ? [arg] : [])], {
      cwd: repoRoot,
      encoding: "utf8",
      timeout: 120_000,
    });
  } catch (e) {
    const err = e as { stderr?: Buffer | string; stdout?: Buffer | string; message?: string };
    throw new Error(`booking fixture ${mode} failed: ${String(err.stderr ?? err.stdout ?? err.message ?? e)}`);
  }
  const line = stdout.split(/\r?\n/).find((l) => l.startsWith(`${tag}:`));
  if (!line) throw new Error(`booking fixture ${mode} produced no ${tag} line. stdout: ${stdout}`);
  return JSON.parse(line.slice(tag.length + 1)) as Record<string, unknown>;
}

function verifyBookingInDb(bookingId: string): BookingEvidence {
  const evidence = runFixture("VERIFY_JSON", "verify", bookingId);
  console.log(`DB_EVIDENCE ${JSON.stringify(evidence)}`);
  return evidence as unknown as BookingEvidence;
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

function dhakaParts(iso: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dhaka",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(iso));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return { date: `${get("year")}-${get("month")}-${get("day")}`, time: `${get("hour")}:${get("minute")}` };
}

test.describe.serial("workflow booking (deterministic fixture, real browser)", () => {
  let manifest: FixtureManifest;
  let bookingId = "";

  test.beforeAll(async () => {
    const m = runFixture("FIXTURE_JSON", "setup");
    manifest = m as unknown as FixtureManifest;
    console.log(`FIXTURE_EVIDENCE ${JSON.stringify(manifest)}`);
    expect(manifest.ok).toBeTruthy();
    expect(manifest.dbHost).toMatch(/localhost|127\.0\.0\.1/);
  });

  test.afterAll(async () => {
    if (bookingId) {
      try {
        const ev = verifyBookingInDb(bookingId);
        console.log(`FINAL_DB_STATUS ${ev.status} booking=${ev.bookingId}`);
      } catch (e) {
        console.log(`FINAL_DB_VERIFY_FAILED ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    const cleanup = runFixture("CLEANUP_JSON", "cleanup");
    console.log(`CLEANUP_EVIDENCE ${JSON.stringify(cleanup)}`);
    expect(cleanup.ok).toBeTruthy();
    expect(cleanup.availabilityRestoredToPrior).toBeTruthy();
  });

  test("deterministic availability: real API returns a future 09:00 Asia/Dhaka slot for the fixture date", async ({ request }) => {
    const weekday = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Dhaka", weekday: "long" }).format(
      new Date(`${manifest.testDate}T12:00:00Z`),
    );
    console.log(`AVAILABILITY_EVIDENCE testDate=${manifest.testDate} weekday=${weekday} tz=${manifest.timezone} slots=${manifest.slotCount}`);

    const res = await request.get(
      `${API_BASE}/api/services/${manifest.serviceId}/available-slots?date=${manifest.testDate}&timezone=${encodeURIComponent(manifest.timezone)}`,
    );
    expect(res.status()).toBe(200);
    const data = (await res.json()) as { serviceId: string; date: string; timezone: string; slots: { startAt: string; endAt: string }[] };
    expect(data.timezone).toBe(manifest.timezone);
    expect(data.slots.length).toBeGreaterThanOrEqual(1);
    const first = data.slots[0];
    expect(first.startAt).toBe(manifest.firstSlot.startAt);
    expect(new Date(first.startAt).getTime()).toBeGreaterThan(Date.now());
    const zoned = dhakaParts(first.startAt);
    expect(zoned.date).toBe(manifest.testDate);
    expect(zoned.time).toBe("09:00");
    console.log(`AVAILABILITY_EVIDENCE firstSlot=${first.startAt} dhaka=${zoned.date} ${zoned.time} (+06:00)`);
  });

  test("full booking lifecycle in the real browser: customer creates, freelancer accepts and completes", async ({ page }, testInfo) => {
    test.setTimeout(240_000);
    const marker = `E2E15A1-${Date.now()}`;
    const expectedDhakaLabel = `${dhakaParts(manifest.firstSlot.startAt).time}`;

    // 1) Customer logs in through the real UI and opens the synthetic published service.
    await login(page, manifest.customerEmail);
    await page.goto(`/services/${manifest.serviceSlug}`, { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("heading", { name: "E2E WF Booking Service" })).toBeVisible({ timeout: 15000 });
    await expect(page.getByText("Request a booking")).toBeVisible({ timeout: 15000 });

    // 2) Deterministic date + the same first slot the API returned.
    await page.locator("#booking-date").fill(manifest.testDate);
    await page.getByRole("button", { name: "Check availability" }).click();
    const slotButton = page.getByRole("button", { name: /^\d{1,2}:\d{2}\s?(AM|PM)$/ }).first();
    await expect(slotButton).toBeVisible({ timeout: 15000 });
    await expect(slotButton).toContainText(expectedDhakaLabel.replace(":00", ":00"));
    await page.locator("#notes").fill(marker);
    await slotButton.click();
    await expect(page.getByText(/Selected:/)).toBeVisible({ timeout: 10000 });

    // 3) Submit through the actual UI; capture the real POST response + booking reference.
    const postPromise = page.waitForResponse(
      (r) => r.url().includes("/api/booking/bookings") && r.request().method() === "POST",
      { timeout: 20000 },
    );
    await page.getByRole("button", { name: "Submit booking request" }).click();
    const postRes = await postPromise;
    console.log(`BOOKING_CREATE_HTTP status=${postRes.status()}`);
    expect(postRes.status()).toBe(201);
    const created = (await postRes.json()) as { id: string; status: string };
    bookingId = created.id;
    expect(bookingId).toBeTruthy();
    expect(created.status).toBe("REQUESTED");
    await expect(page.getByText("Booking request submitted. The provider will review it.")).toBeVisible({ timeout: 15000 });

    // DB persistence immediately after creation.
    const afterCreate = verifyBookingInDb(bookingId);
    expect(afterCreate.status).toBe("REQUESTED");
    expect(afterCreate.startAt).toBe(manifest.firstSlot.startAt);
    expect(afterCreate.customerIsFixtureCustomer).toBeTruthy();
    expect(afterCreate.freelancerIsFixtureFreelancer).toBeTruthy();

    const customerCard = () =>
      page.locator(`xpath=//p[contains(normalize-space(.),"${marker}")]/ancestor::div[contains(@class,"flex")][1]`);

    // 4) Booking appears in the customer dashboard as REQUESTED.
    await page.goto("/dashboard/customer/bookings", { waitUntil: "domcontentloaded" });
    await expect(customerCard()).toBeVisible({ timeout: 15000 });
    await expect(customerCard()).toContainText("E2E WF Booking Service");
    await expect(customerCard()).toContainText("REQUESTED");
    await page.screenshot({ path: path.join(testInfo.outputDir, "booking-requested-customer.png"), fullPage: true });

    // 5) Owning freelancer logs in and sees the same booking.
    await logout(page);
    await login(page, manifest.freelancerEmail);
    await page.goto("/dashboard/freelancer/bookings", { waitUntil: "domcontentloaded" });
    const freelancerCard = () =>
      page.locator(`xpath=//p[contains(normalize-space(.),"${marker}")]/ancestor::div[contains(@class,"flex")][1]`);
    await expect(freelancerCard()).toBeVisible({ timeout: 15000 });
    await expect(freelancerCard()).toContainText("E2E Customer");
    await expect(freelancerCard()).toContainText("REQUESTED");

    // 6) Freelancer accepts through the actual UI.
    const acceptPromise = page.waitForResponse(
      (r) => r.url().includes(`/bookings/${bookingId}/accept`) && r.request().method() === "PATCH",
      { timeout: 20000 },
    );
    await freelancerCard().getByRole("button", { name: "Accept" }).click();
    const acceptRes = await acceptPromise;
    console.log(`BOOKING_ACCEPT_HTTP status=${acceptRes.status()}`);
    expect(acceptRes.status()).toBe(200);
    await expect(freelancerCard()).toContainText("ACCEPTED", { timeout: 15000 });
    expect(verifyBookingInDb(bookingId).status).toBe("ACCEPTED");
    await page.screenshot({ path: path.join(testInfo.outputDir, "booking-accepted-freelancer.png"), fullPage: true });

    // 7) Invalid transition (REJECTED from ACCEPTED) is denied; no DB mutation.
    //    The UI correctly renders no Reject action for ACCEPTED bookings, so the
    //    state-machine denial is exercised via an authenticated request in the
    //    same real browser context.
    await expect(freelancerCard().getByRole("button", { name: "Reject" })).toHaveCount(0);
    const invalidRes = await page.request.patch(`/api/booking/bookings/${bookingId}/reject`);
    console.log(`BOOKING_INVALID_TRANSITION_HTTP status=${invalidRes.status()}`);
    expect(invalidRes.status()).toBe(400);
    const invalidBody = (await invalidRes.json().catch(() => null)) as { message?: string } | null;
    expect(String(invalidBody?.message ?? "")).toContain("Cannot transition booking from ACCEPTED to REJECTED");
    expect(verifyBookingInDb(bookingId).status).toBe("ACCEPTED");
    await expect(freelancerCard()).toContainText("ACCEPTED", { timeout: 15000 });

    // 8) Freelancer completes through the actual UI.
    const completePromise = page.waitForResponse(
      (r) => r.url().includes(`/bookings/${bookingId}/complete`) && r.request().method() === "PATCH",
      { timeout: 20000 },
    );
    await freelancerCard().getByRole("button", { name: "Complete" }).click();
    const completeRes = await completePromise;
    console.log(`BOOKING_COMPLETE_HTTP status=${completeRes.status()}`);
    expect(completeRes.status()).toBe(200);
    await expect(freelancerCard()).toContainText("COMPLETED", { timeout: 15000 });
    const afterComplete = verifyBookingInDb(bookingId);
    expect(afterComplete.status).toBe("COMPLETED");
    expect(afterComplete.startAt).toBe(manifest.firstSlot.startAt);
    await page.screenshot({ path: path.join(testInfo.outputDir, "booking-completed-freelancer.png"), fullPage: true });

    // 9) Cross-user attempt: another freelancer (synthetic seller) must be denied.
    await logout(page);
    await login(page, manifest.outsiderEmail);
    await page.goto("/dashboard/freelancer/bookings", { waitUntil: "domcontentloaded" });
    await expect(page.getByText(marker)).toHaveCount(0);
    const crossGet = await page.request.get(`/api/booking/bookings/${bookingId}`);
    console.log(`CROSS_USER_GET_HTTP status=${crossGet.status()}`);
    expect(crossGet.status()).toBe(403);
    const crossComplete = await page.request.patch(`/api/booking/bookings/${bookingId}/complete`);
    console.log(`CROSS_USER_COMPLETE_HTTP status=${crossComplete.status()}`);
    expect(crossComplete.status()).toBe(403);
    const crossAccept = await page.request.patch(`/api/booking/bookings/${bookingId}/accept`);
    console.log(`CROSS_USER_ACCEPT_HTTP status=${crossAccept.status()}`);
    expect(crossAccept.status()).toBe(403);
    expect(verifyBookingInDb(bookingId).status).toBe("COMPLETED");

    // 10) Customer sees the final COMPLETED state in the UI.
    await logout(page);
    await login(page, manifest.customerEmail);
    await page.goto("/dashboard/customer/bookings", { waitUntil: "domcontentloaded" });
    await expect(customerCard()).toBeVisible({ timeout: 15000 });
    await expect(customerCard()).toContainText("COMPLETED");
    await page.screenshot({ path: path.join(testInfo.outputDir, "booking-completed-customer.png"), fullPage: true });
  });
});
