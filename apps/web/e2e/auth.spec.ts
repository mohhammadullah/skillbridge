import { test, expect, type Page } from "@playwright/test";

const PASSWORD = process.env.E2E_TEST_PASSWORD || "E2e!SkillBridge123";

async function login(page: Page, email: string) {
  await page.goto("/login", { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(/\/dashboard/, { timeout: 20000 });
}

async function expectGuestHeader(page: Page) {
  const header = page.locator("header");
  await expect(header.getByRole("link", { name: "Sign in" })).toBeVisible({ timeout: 15000 });
  await expect(header.getByRole("link", { name: "Get started" })).toBeVisible();
  await expect(header.getByRole("link", { name: "Dashboard" })).toHaveCount(0);
}

async function logoutFromDashboard(page: Page) {
  // open account menu
  const menuBtn = page.locator("button", { hasText: /Freelancer|Customer|Admin/ }).first();
  await menuBtn.click();
  await page.getByRole("menuitem", { name: "Logout" }).click();
  await page.waitForURL(/\/login/, { timeout: 20000 });
}

test.describe("authenticated role e2e", () => {
  test("customer login/dashboard/logout flow", async ({ page }) => {
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expectGuestHeader(page);

    await login(page, "e2e-customer@skillbridge.test");
    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.getByText("E2E Customer").first()).toBeVisible({ timeout: 15000 });
    await expect(page.getByText("Role: Customer").first()).toBeVisible();

    // navbar on public page should show Dashboard, not guest CTAs
    await page.goto("/", { waitUntil: "domcontentloaded" });
    const header = page.locator("header");
    await expect(header.getByRole("link", { name: "Dashboard" })).toBeVisible({ timeout: 15000 });
    await expect(header.getByRole("link", { name: "Sign in" })).toHaveCount(0);

    // refresh keeps session
    await page.goto("/dashboard", { waitUntil: "domcontentloaded" });
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.getByText("Role: Customer").first()).toBeVisible({ timeout: 15000 });

    await logoutFromDashboard(page);
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expectGuestHeader(page);
  });

  test("freelancer (no capabilities) sees onboarding links not management", async ({ page }) => {
    await login(page, "e2e-freelancer@skillbridge.test");
    await expect(page.getByText("Role: Freelancer").first()).toBeVisible({ timeout: 15000 });
    await expect(page.getByRole("link", { name: "Become a Seller" }).first()).toBeVisible();
    await expect(page.getByRole("link", { name: "Provider setup" }).first()).toBeVisible();
    await expect(page.getByRole("link", { name: "My Products" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Seller Orders" })).toHaveCount(0);
  });

  test("seller-capable freelancer sees seller management links", async ({ page }) => {
    await login(page, "e2e-seller@skillbridge.test");
    await expect(page.getByText("Role: Freelancer").first()).toBeVisible({ timeout: 15000 });
    await expect(page.getByRole("link", { name: "My Products" }).first()).toBeVisible();
    await expect(page.getByRole("link", { name: "Seller Orders" }).first()).toBeVisible();
    await expect(page.getByRole("link", { name: "Become a Seller" })).toHaveCount(0);
  });

  test("provider-capable freelancer sees provider management links", async ({ page }) => {
    await login(page, "e2e-provider@skillbridge.test");
    await expect(page.getByText("Role: Freelancer").first()).toBeVisible({ timeout: 15000 });
    await expect(page.getByRole("link", { name: "Appointment Services" }).first()).toBeVisible();
    await expect(page.getByRole("link", { name: "Provider setup" })).toHaveCount(0);
  });

  test("admin login and admin dashboard access", async ({ page }) => {
    await login(page, "e2e-admin@skillbridge.test");
    await expect(page.getByText("Role: Admin").first()).toBeVisible({ timeout: 15000 });
    await page.goto("/dashboard/admin", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("heading", { name: /Admin workspace/i })).toBeVisible({ timeout: 15000 });
    await page.goto("/dashboard/admin/payments", { waitUntil: "domcontentloaded" });
    await expect(page.getByText(/Payments/i).first()).toBeVisible({ timeout: 15000 });
  });
});
