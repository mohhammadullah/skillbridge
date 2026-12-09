import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { test, expect, type Page } from "@playwright/test";

const PASSWORD = process.env.E2E_TEST_PASSWORD || "E2e!SkillBridge123";
const API_BASE = process.env.PLAYWRIGHT_API_URL || "http://127.0.0.1:4000";

function findRepoRoot(): string {
  const candidates = [process.cwd(), path.resolve(process.cwd(), "..", "..")];
  for (const c of candidates) {
    if (fs.existsSync(path.join(c, "apps", "web", "e2e", "appointment-fixture.mjs"))) return c;
  }
  return candidates[1];
}

const repoRoot = findRepoRoot();
const fixturePath = path.join(repoRoot, "apps", "web", "e2e", "appointment-fixture.mjs");

interface FixtureManifest {
  ok: boolean;
  dbHost: string;
  dbName: string;
  customerEmail: string;
  customerId: string;
  providerEmail: string;
  providerId: string;
  providerProfileId: string;
  otherProviderEmail: string;
  otherProviderId: string;
  unrelatedEmail: string;
  serviceTitle: string;
  durationMin: number;
  priceMinor: number;
  timezone: string;
  testDate: string;
  priorRules: Array<{ dayOfWeek: number; startTime: string; endTime: string; isActive: boolean }>;
}

function runFixture(tag: string, args: string[]): Record<string, unknown> {
  let stdout = "";
  try {
    stdout = execFileSync("node", [fixturePath, ...args], { cwd: repoRoot, encoding: "utf8", timeout: 120_000 });
  } catch (e) {
    const err = e as { stderr?: Buffer | string; stdout?: Buffer | string; message?: string };
    throw new Error(`appointment fixture ${args.join(" ")} failed: ${String(err.stderr ?? err.stdout ?? err.message ?? e)}`);
  }
  const line = stdout.split(/\r?\n/).find((l) => l.startsWith(`${tag}:`));
  if (!line) throw new Error(`appointment fixture ${args.join(" ")} produced no ${tag} line. stdout: ${stdout}`);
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

/** Provider forms use bare <Label> without htmlFor; locate input by its field container. */
function fieldByLabel(page: Page, label: string) {
  return page.locator(`xpath=//div[contains(@class,'space-y-2')][.//label[normalize-space()='${label}']]//input`);
}

function cardContaining(page: Page, text: string) {
  return page.locator(`xpath=//p[contains(normalize-space(.),"${text}")]/ancestor::div[.//button][1]`);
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

test.describe.serial("workflow appointment (deterministic fixture, real browser)", () => {
  let manifest: FixtureManifest;
  let serviceId = "";
  let bookingId = "";
  let bookingNumber = "";
  let firstSlotStartAt = "";
  let secondBookingId = "";

  test.beforeAll(async () => {
    const m = runFixture("FIXTURE_JSON", ["setup"]);
    manifest = m as unknown as FixtureManifest;
    console.log(`FIXTURE_EVIDENCE ${JSON.stringify(manifest)}`);
    expect(manifest.ok).toBeTruthy();
    expect(manifest.dbHost).toMatch(/localhost|127\.0\.0\.1/);
    expect(manifest.timezone).toBe("Asia/Dhaka");
  });

  test.afterAll(async () => {
    if (bookingId) {
      try {
        const ev = verifyDb(["booking", bookingId]);
        console.log(`FINAL_DB_BOOKING_STATUS ${String(ev.status)} paymentCount=${String(ev.paymentCount)}`);
        expect(ev.paymentCount).toBe(0);
      } catch (e) {
        console.log(`FINAL_DB_VERIFY_FAILED ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    const cleanup = runFixture("CLEANUP_JSON", ["cleanup"]);
    console.log(`CLEANUP_EVIDENCE ${JSON.stringify(cleanup)}`);
    expect(cleanup.ok).toBeTruthy();
    expect(cleanup.availabilityRestoredToPrior).toBeTruthy();
    expect(cleanup.remainingFixtureServices).toBe(0);
  });

  test("prerequisites: fixture service is not publicly listed before creation", async ({ request }) => {
    const res = await request.get(`${API_BASE}/api/appointment-services?q=${encodeURIComponent(manifest.serviceTitle)}`);
    expect(res.status()).toBe(200);
    const data = (await res.json()) as { items: unknown[] };
    expect(data.items).toHaveLength(0);
  });

  test("provider publishes service and sets availability, customer books, provider confirms and completes (real browser)", async ({ page, request }, testInfo) => {
    test.setTimeout(300_000);
    const weekday = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Dhaka", weekday: "long" }).format(
      new Date(`${manifest.testDate}T12:00:00Z`),
    );
    console.log(`APPOINTMENT_EVIDENCE testDate=${manifest.testDate} weekday=${weekday} tz=${manifest.timezone}`);

    // ---- Provider: create draft service through the real form ----
    await login(page, manifest.providerEmail);
    await page.goto("/dashboard/provider/appointment-services", { waitUntil: "domcontentloaded" });
    await expect(page.getByText("Your appointment provider profile is active.")).toBeVisible({ timeout: 15000 });
    await fieldByLabel(page, "Title").fill(manifest.serviceTitle);
    await fieldByLabel(page, "Description").fill("Deterministic synthetic appointment service for the Phase 15A.3 browser E2E.");
    await fieldByLabel(page, "Category").fill("e2e-appointment-test");
    await fieldByLabel(page, "Duration (minutes)").fill(String(manifest.durationMin));
    await fieldByLabel(page, "Price (minor units)").fill(String(manifest.priceMinor));

    const createPromise = page.waitForResponse(
      (r) => r.url().includes("/api/appointment-services/create") && r.request().method() === "POST",
      { timeout: 20000 },
    );
    await page.getByRole("button", { name: "Create draft service" }).click();
    const createRes = await createPromise;
    console.log(`APPT_SERVICE_CREATE_HTTP status=${createRes.status()}`);
    expect(createRes.status()).toBe(201);
    const created = (await createRes.json()) as { id: string; status: string };
    serviceId = created.id;
    expect(serviceId).toBeTruthy();
    expect(created.status).toBe("DRAFT");
    await expect(page.getByText("Service created.")).toBeVisible({ timeout: 15000 });

    const svcCard = cardContaining(page, manifest.serviceTitle);
    await expect(svcCard).toContainText("DRAFT", { timeout: 15000 });

    // DRAFT is not publicly visible.
    const draftPublic = await request.get(`${API_BASE}/api/appointment-services/${serviceId}`);
    console.log(`APPT_SERVICE_DRAFT_PUBLIC_HTTP status=${draftPublic.status()}`);
    expect(draftPublic.status()).toBe(404);

    // ---- Provider: configure availability for all 7 days through the real availability UI ----
    await page.goto("/dashboard/provider/availability", { waitUntil: "domcontentloaded" });
    // Wait for the initial availability load to settle; the page re-renders its
    // rule rows from the loaded state, which would overwrite edits made earlier.
    await page.waitForLoadState("networkidle");
    await expect(page.getByRole("button", { name: "Save availability" })).toBeVisible({ timeout: 15000 });
    await expect(page.getByRole("button", { name: "Remove" }).first()).toBeVisible({ timeout: 15000 });
    // Remove every pre-existing/default rule row, then add 7 deterministic rows.
    while ((await page.getByRole("button", { name: "Remove" }).count()) > 0) {
      await page.getByRole("button", { name: "Remove" }).first().click();
    }
    for (let i = 0; i < 7; i++) {
      await page.getByRole("button", { name: "Add rule" }).click();
    }
    const inputs = page.locator("input");
    await expect(inputs).toHaveCount(21);
    for (let day = 0; day < 7; day++) {
      await inputs.nth(day * 3).fill(String(day), { timeout: 15000 });
      await inputs.nth(day * 3 + 1).fill("09:00", { timeout: 15000 });
      await inputs.nth(day * 3 + 2).fill("17:00", { timeout: 15000 });
      await expect(inputs.nth(day * 3)).toHaveValue(String(day));
    }
    const savePromise = page.waitForResponse(
      (r) => r.url().includes("/api/appointment-providers/me/availability") && r.request().method() === "PUT",
      { timeout: 20000 },
    );
    await page.getByRole("button", { name: "Save availability" }).click();
    const saveRes = await savePromise;
    console.log(`APPT_AVAILABILITY_SAVE_HTTP status=${saveRes.status()}`);
    expect(saveRes.ok()).toBeTruthy();
    await expect(page.getByText("Availability saved.")).toBeVisible({ timeout: 15000 });

    // ---- Provider: activate the service through the real UI ----
    await page.goto("/dashboard/provider/appointment-services", { waitUntil: "domcontentloaded" });
    const svcCard2 = cardContaining(page, manifest.serviceTitle);
    await expect(svcCard2).toBeVisible({ timeout: 15000 });
    const activatePromise = page.waitForResponse(
      (r) => r.url().includes(`/appointment-services/${serviceId}/activate`) && r.request().method() === "POST",
      { timeout: 20000 },
    );
    await svcCard2.getByRole("button", { name: "Activate", exact: true }).click();
    const activateRes = await activatePromise;
    console.log(`APPT_SERVICE_ACTIVATE_HTTP status=${activateRes.status()}`);
    expect(activateRes.ok()).toBeTruthy();
    await expect(svcCard2).toContainText("ACTIVE", { timeout: 15000 });
    expect(verifyDb(["service", serviceId]).status).toBe("ACTIVE");

    // ---- Deterministic availability via the real slots API (before customer booking) ----
    const slotsRes = await request.get(`${API_BASE}/api/appointment-services/${serviceId}/availability?date=${manifest.testDate}`);
    expect(slotsRes.status()).toBe(200);
    const slotsData = (await slotsRes.json()) as { timezone: string; slots: Array<{ startAt: string; endAt: string; label: string }> };
    expect(slotsData.timezone).toBe(manifest.timezone);
    expect(slotsData.slots.length).toBeGreaterThanOrEqual(1);
    const firstSlot = slotsData.slots[0];
    firstSlotStartAt = firstSlot.startAt;
    expect(new Date(firstSlot.startAt).getTime()).toBeGreaterThan(Date.now());
    const zoned = dhakaParts(firstSlot.startAt);
    expect(zoned.date).toBe(manifest.testDate);
    expect(zoned.time).toBe("09:00");
    expect(firstSlot.label).toBe("09:00 - 09:30");
    console.log(`APPT_SLOTS_EVIDENCE count=${slotsData.slots.length} first=${firstSlot.startAt} label=${firstSlot.label} dhaka=${zoned.date} ${zoned.time}`);

    // Provider role checks (provider context): cannot book own service.
    const ownBook = await page.request.post("/api/appointments", { data: { serviceId, startAt: firstSlotStartAt } });
    console.log(`APPT_OWN_BOOK_HTTP status=${ownBook.status()}`);
    expect(ownBook.status()).toBe(400);

    // ---- Customer: discover, load slots, book first slot through the real UI ----
    await logout(page);
    await login(page, manifest.customerEmail);
    await page.goto("/appointments", { waitUntil: "domcontentloaded" });
    await page.getByPlaceholder("Search appointment services").fill(manifest.serviceTitle);
    await page.getByRole("button", { name: "Search" }).click();
    await expect(page.getByText(manifest.serviceTitle).first()).toBeVisible({ timeout: 15000 });
    await page.getByRole("link", { name: "View & book" }).click();
    await page.waitForURL(new RegExp(`/appointments/${serviceId}$`), { timeout: 15000 });
    await expect(page.getByRole("heading", { name: manifest.serviceTitle })).toBeVisible({ timeout: 15000 });

    await page.locator('input[type="date"]').fill(manifest.testDate);
    await page.getByRole("button", { name: "Load slots" }).click();
    const firstSlotBtn = page.getByRole("button", { name: "09:00 - 09:30" });
    await expect(firstSlotBtn).toBeVisible({ timeout: 15000 });

    const bookPromise = page.waitForResponse(
      (r) => r.url().includes("/api/appointments") && r.request().method() === "POST",
      { timeout: 20000 },
    );
    await firstSlotBtn.click();
    const bookRes = await bookPromise;
    console.log(`APPT_BOOK_HTTP status=${bookRes.status()}`);
    expect(bookRes.status()).toBe(201);
    const booking = (await bookRes.json()) as { id: string; bookingNumber: string; status: string };
    bookingId = booking.id;
    bookingNumber = booking.bookingNumber;
    expect(booking.status).toBe("PENDING");
    await expect(page.getByText("Appointment requested.")).toBeVisible({ timeout: 15000 });
    // Booked slot disappears after UI slot reload.
    await expect(page.getByRole("button", { name: "09:00 - 09:30" })).toHaveCount(0);
    await page.screenshot({ path: path.join(testInfo.outputDir, "appointment-booked-customer.png"), fullPage: true });

    const afterBook = verifyDb(["booking", bookingId]);
    expect(afterBook.status).toBe("PENDING");
    expect(afterBook.startAt).toBe(firstSlotStartAt);
    expect(afterBook.paymentCount).toBe(0);
    expect(afterBook.pairingBookingCount).toBe(1);

    // Duplicate booking of the same slot + unavailable/past/invalid payloads (customer context).
    const dupRes = await page.request.post("/api/appointments", { data: { serviceId, startAt: firstSlotStartAt } });
    console.log(`APPT_DUPLICATE_BOOK_HTTP status=${dupRes.status()}`);
    expect(dupRes.status()).toBe(409);
    const pastRes = await page.request.post("/api/appointments", {
      data: { serviceId, startAt: new Date(Date.now() - 3600_000).toISOString() },
    });
    console.log(`APPT_PAST_BOOK_HTTP status=${pastRes.status()}`);
    expect(pastRes.status()).toBe(400);
    const outsideRes = await page.request.post("/api/appointments", {
      data: { serviceId, startAt: `${manifest.testDate}T02:00:00.000Z` }, // 08:00 Asia/Dhaka, before window
    });
    console.log(`APPT_OUTSIDE_WINDOW_BOOK_HTTP status=${outsideRes.status()}`);
    expect(outsideRes.status()).toBe(409);
    const invalidPayload = await page.request.post("/api/appointments", { data: { serviceId: "not-a-uuid", startAt: firstSlotStartAt } });
    console.log(`APPT_INVALID_PAYLOAD_HTTP status=${invalidPayload.status()}`);
    expect(invalidPayload.status()).toBe(400);
    const custCreateSvc = await page.request.post("/api/appointment-services/create", {
      data: { title: "Customer Should Fail", description: "Role guard must reject this payload.", durationMin: 30, priceMinor: 100 },
    });
    console.log(`APPT_CUSTOMER_CREATE_SERVICE_HTTP status=${custCreateSvc.status()} body=${(await custCreateSvc.text()).slice(0, 200)}`);
    // Denied: role guard (403) or provider-profile requirement (404) — either way no mutation.
    expect([403, 404]).toContain(custCreateSvc.status());
    expect(verifyDb(["booking", bookingId]).pairingBookingCount).toBe(1);

    // ---- Customer dashboard shows PENDING ----
    await page.goto("/dashboard/customer/appointments", { waitUntil: "domcontentloaded" });
    await expect(page.getByText(bookingNumber)).toBeVisible({ timeout: 15000 });
    await expect(page.getByText("PENDING")).toBeVisible();

    // ---- Provider: sees PENDING, confirms through UI (fixed REQUESTED->PENDING gate) ----
    await logout(page);
    await login(page, manifest.providerEmail);
    await page.goto("/dashboard/provider/appointments", { waitUntil: "domcontentloaded" });
    const provCard = cardContaining(page, bookingNumber);
    await expect(provCard).toBeVisible({ timeout: 15000 });
    await expect(provCard).toContainText("E2E Customer");
    await expect(provCard).toContainText("PENDING");

    const confirmPromise = page.waitForResponse(
      (r) => r.url().includes(`/appointments/${bookingId}/confirm`) && r.request().method() === "POST",
      { timeout: 20000 },
    );
    await provCard.getByRole("button", { name: "Confirm" }).click();
    const confirmRes = await confirmPromise;
    console.log(`APPT_CONFIRM_HTTP status=${confirmRes.status()}`);
    expect(confirmRes.ok()).toBeTruthy();
    await expect(provCard).toContainText("CONFIRMED", { timeout: 15000 });
    const afterConfirm = verifyDb(["booking", bookingId]);
    expect(afterConfirm.status).toBe("CONFIRMED");
    expect(afterConfirm.confirmedAt).not.toBeNull();

    // Invalid transition: reject from CONFIRMED (provider context API; UI renders no Reject then).
    const badReject = await page.request.post(`/api/appointments/${bookingId}/reject`, { data: {} });
    console.log(`APPT_INVALID_REJECT_HTTP status=${badReject.status()}`);
    expect(badReject.status()).toBe(409);
    expect(verifyDb(["booking", bookingId]).status).toBe("CONFIRMED");

    // ---- Provider completes through UI ----
    const completePromise = page.waitForResponse(
      (r) => r.url().includes(`/appointments/${bookingId}/complete`) && r.request().method() === "POST",
      { timeout: 20000 },
    );
    await provCard.getByRole("button", { name: "Complete" }).click();
    const completeRes = await completePromise;
    console.log(`APPT_COMPLETE_HTTP status=${completeRes.status()}`);
    expect(completeRes.ok()).toBeTruthy();
    await expect(provCard).toContainText("COMPLETED", { timeout: 15000 });
    const afterComplete = verifyDb(["booking", bookingId]);
    expect(afterComplete.status).toBe("COMPLETED");
    expect(afterComplete.completedAt).not.toBeNull();
    expect(afterComplete.paymentCount).toBe(0);
    await page.screenshot({ path: path.join(testInfo.outputDir, "appointment-completed-provider.png"), fullPage: true });

    // ---- Customer: second booking cancelled through real UI (fixed POST cancel) ----
    await logout(page);
    await login(page, manifest.customerEmail);
    await page.goto(`/appointments/${serviceId}`, { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("heading", { name: manifest.serviceTitle })).toBeVisible({ timeout: 15000 });
    await page.locator('input[type="date"]').fill(manifest.testDate);
    await page.getByRole("button", { name: "Load slots" }).click();
    const secondSlotBtn = page.getByRole("button", { name: "09:30 - 10:00" });
    await expect(secondSlotBtn).toBeVisible({ timeout: 15000 });
    const book2Promise = page.waitForResponse(
      (r) => r.url().includes("/api/appointments") && r.request().method() === "POST",
      { timeout: 20000 },
    );
    await secondSlotBtn.click();
    const book2Res = await book2Promise;
    console.log(`APPT_BOOK2_HTTP status=${book2Res.status()}`);
    expect(book2Res.status()).toBe(201);
    const booking2 = (await book2Res.json()) as { id: string; bookingNumber: string; status: string };
    secondBookingId = booking2.id;
    expect(booking2.status).toBe("PENDING");

    // Customer cannot confirm (providerOnly) — API in customer context.
    const custConfirm = await page.request.post(`/api/appointments/${secondBookingId}/confirm`, { data: {} });
    console.log(`APPT_CUSTOMER_CONFIRM_HTTP status=${custConfirm.status()}`);
    expect(custConfirm.status()).toBe(403);

    await page.goto("/dashboard/customer/appointments", { waitUntil: "domcontentloaded" });
    const custCard2 = cardContaining(page, booking2.bookingNumber);
    await expect(custCard2).toBeVisible({ timeout: 15000 });
    page.once("dialog", (d) => void d.accept());
    const cancelPromise = page.waitForResponse(
      (r) => r.url().includes(`/appointments/${secondBookingId}/cancel`) && r.request().method() === "POST",
      { timeout: 20000 },
    );
    await custCard2.getByRole("button", { name: "Cancel" }).click();
    const cancelRes = await cancelPromise;
    console.log(`APPT_CUSTOMER_CANCEL_HTTP status=${cancelRes.status()}`);
    expect(cancelRes.ok()).toBeTruthy();
    await expect(custCard2).toContainText("CANCELLED", { timeout: 15000 });
    const afterCancel = verifyDb(["booking", secondBookingId]);
    expect(afterCancel.status).toBe("CANCELLED");
    expect(afterCancel.cancelledAt).not.toBeNull();

    // ---- Cross-user: other provider and unrelated user cannot access/mutate ----
    await logout(page);
    await login(page, manifest.otherProviderEmail);
    const otherGet = await page.request.get(`/api/appointments/${bookingId}`);
    console.log(`APPT_OTHER_PROVIDER_GET_HTTP status=${otherGet.status()}`);
    expect(otherGet.status()).toBe(403);
    const otherConfirm = await page.request.post(`/api/appointments/${bookingId}/confirm`, { data: {} });
    console.log(`APPT_OTHER_PROVIDER_CONFIRM_HTTP status=${otherConfirm.status()}`);
    expect(otherConfirm.status()).toBe(403);

    await logout(page);
    await login(page, manifest.unrelatedEmail);
    const unrelatedGet = await page.request.get(`/api/appointments/${bookingId}`);
    console.log(`APPT_UNRELATED_GET_HTTP status=${unrelatedGet.status()}`);
    expect(unrelatedGet.status()).toBe(403);
    await page.context().clearCookies();
    const anonGet = await page.request.get(`/api/appointments/${bookingId}`);
    console.log(`APPT_ANON_GET_HTTP status=${anonGet.status()}`);
    expect(anonGet.status()).toBe(401);

    expect(verifyDb(["booking", bookingId]).status).toBe("COMPLETED");
    expect(verifyDb(["booking", secondBookingId]).status).toBe("CANCELLED");

    // ---- Final customer view ----
    await login(page, manifest.customerEmail);
    await page.goto("/dashboard/customer/appointments", { waitUntil: "domcontentloaded" });
    await expect(page.getByText(bookingNumber)).toBeVisible({ timeout: 15000 });
    await expect(page.getByText("COMPLETED")).toBeVisible();
    await page.screenshot({ path: path.join(testInfo.outputDir, "appointment-final-customer.png"), fullPage: true });
  });
});
