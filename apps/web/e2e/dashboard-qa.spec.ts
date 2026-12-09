import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const PASSWORD = process.env.E2E_TEST_PASSWORD || "E2e!SkillBridge123";

async function login(page: Page, email: string) {
  await page.goto("/login", { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(/\/dashboard/, { timeout: 20000 });
}

async function assertNoHorizontalOverflow(page: Page, label: string) {
  const hasOverflow = await page.evaluate(() => {
    const el = document.documentElement;
    return el.scrollWidth > el.clientWidth + 2;
  });
  expect(hasOverflow, `horizontal overflow: ${label}`).toBeFalsy();
}

async function runAxe(page: Page, label: string) {
  const results = await new AxeBuilder({ page })
    .disableRules(["color-contrast"]) // contrast measured separately/manual; can be noisy
    .analyze();
  const serious = results.violations.filter((v) => v.impact === "critical" || v.impact === "serious");
  expect(serious.map((v) => ({id:v.id,impact:v.impact,nodes:v.nodes.slice(0,2).map(n=>({html:n.html.slice(0,160),target:n.target}))})), `axe serious/critical: ${label}`).toEqual([]);
}

const viewports = [
  { name: "360x800", width: 360, height: 800 },
  { name: "390x844", width: 390, height: 844 },
  { name: "768x1024", width: 768, height: 1024 },
  { name: "1440x900", width: 1440, height: 900 },
];

const routesByRole: Record<string, { email: string; routes: string[] }> = {
  customer: {
    email: "e2e-customer@skillbridge.test",
    routes: ["/dashboard", "/dashboard/customer", "/dashboard/customer/bookings", "/dashboard/customer/orders", "/dashboard/customer/cart", "/dashboard/customer/appointments", "/dashboard/client/projects", "/dashboard/customer/contracts", "/dashboard/customer/payments", "/dashboard/customer/reviews", "/dashboard/customer/reports", "/dashboard/customer/disputes", "/dashboard/messages", "/dashboard/notifications", "/dashboard/profile"],
  },
  freelancer: {
    email: "e2e-freelancer@skillbridge.test",
    routes: ["/dashboard", "/dashboard/freelancer", "/dashboard/freelancer/services", "/dashboard/freelancer/bookings", "/dashboard/freelancer/availability", "/dashboard/freelancer/proposals", "/dashboard/freelancer/contracts", "/dashboard/freelancer/orders", "/dashboard/freelancer/earnings", "/dashboard/business/profile", "/dashboard/messages", "/dashboard/notifications", "/dashboard/profile"],
  },
  seller: {
    email: "e2e-seller@skillbridge.test",
    routes: ["/dashboard/seller", "/dashboard/seller/products", "/dashboard/seller/orders", "/dashboard/seller/earnings"],
  },
  provider: {
    email: "e2e-provider@skillbridge.test",
    routes: ["/dashboard/provider/appointment-services", "/dashboard/provider/availability", "/dashboard/provider/appointments", "/dashboard/provider/earnings", "/dashboard/provider/verification"],
  },
  admin: {
    email: "e2e-admin@skillbridge.test",
    routes: ["/dashboard/admin", "/dashboard/admin/services", "/dashboard/admin/categories", "/dashboard/admin/payments", "/dashboard/admin/reconciliation", "/dashboard/admin/reviews", "/dashboard/admin/reports", "/dashboard/admin/disputes", "/dashboard/admin/verifications", "/dashboard/admin/audit-logs", "/dashboard/admin/local-businesses"],
  },
};

for (const [role, cfg] of Object.entries(routesByRole)) {
  test.describe(`dashboard responsive ${role}`, () => {
    test(`${role} key routes have no horizontal overflow across viewports`, async ({ page }) => {
      test.setTimeout(180_000);
      await login(page, cfg.email);
      for (const vp of viewports) {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        for (const route of cfg.routes) {
          const res = await page.goto(route, { waitUntil: "domcontentloaded" });
          expect(res?.status() ?? 0, `status ${role} ${route} ${vp.name}`).toBeLessThan(500);
          await expect(page.locator("body")).toBeVisible();
          await assertNoHorizontalOverflow(page, `${role} ${route} ${vp.name}`);
        }
      }
    });
  });
}

test("accessibility smoke: customer dashboard and admin dashboard", async ({ page }) => {
  test.setTimeout(120_000);
  await login(page, "e2e-customer@skillbridge.test");
  await page.goto("/dashboard", { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle");
  await runAxe(page, "customer /dashboard");

  await login(page, "e2e-admin@skillbridge.test");
  await page.goto("/dashboard/admin", { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle");
  await runAxe(page, "admin /dashboard/admin");
});

test("keyboard smoke: login form and dashboard nav", async ({ page }) => {
  await page.goto("/login", { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  const focused = await page.evaluate(() => document.activeElement?.tagName?.toLowerCase() || "");
  expect(["a", "button", "input", "select", "textarea"]).toContain(focused);

  await login(page, "e2e-customer@skillbridge.test");
  await page.goto("/dashboard", { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle");
  for (let i = 0; i < 4; i++) await page.keyboard.press("Tab");
  const focused2 = await page.evaluate(() => {
    const el = document.activeElement;
    if (!el || el === document.body) return "";
    return el.tagName.toLowerCase();
  });
  expect(["a", "button", "input", "select", "textarea"]).toContain(focused2);
});
