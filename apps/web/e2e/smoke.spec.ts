import { test, expect } from "@playwright/test";

const publicRoutes = ["/", "/services", "/products", "/appointments", "/projects", "/local", "/login", "/register"];

test.describe("public smoke", () => {
  for (const route of publicRoutes) {
    test(`guest can load ${route}`, async ({ page }) => {
      const errors: string[] = [];
      page.on("pageerror", (err) => errors.push(String(err)));
      const res = await page.goto(route, { waitUntil: "domcontentloaded" });
      expect(res?.status(), `status for ${route}`).toBeLessThan(400);
      await expect(page.locator("body")).toBeVisible();
      // no fatal Next error overlay
      await expect(page.locator("text=Application error")).toHaveCount(0);
      const severe = errors.filter((e) => !e.includes("ResizeObserver") && !e.includes("favicon"));
      expect(severe, `page errors on ${route}`).toEqual([]);
    });
  }
});

test("guest header shows sign in/get started on desktop", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const header = page.locator("header");
  await expect(header.getByRole("link", { name: "Sign in" })).toBeVisible({ timeout: 15000 });
  await expect(header.getByRole("link", { name: "Get started" })).toBeVisible({ timeout: 15000 });
  await expect(header.getByRole("link", { name: "Dashboard" })).toHaveCount(0);
});

test("login page renders form", async ({ page }) => {
  await page.goto("/login", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "Welcome back" }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
  await expect(page.getByLabel("Email address")).toBeVisible();
});

test.describe("responsive no-horizontal-overflow", () => {
  const viewports = [
    { name: "360x800", width: 360, height: 800 },
    { name: "390x844", width: 390, height: 844 },
    { name: "768x1024", width: 768, height: 1024 },
    { name: "1440x900", width: 1440, height: 900 },
  ];
  for (const vp of viewports) {
    test(`home has no horizontal overflow at ${vp.name}`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto("/", { waitUntil: "domcontentloaded" });
      const hasOverflow = await page.evaluate(() => {
        const el = document.documentElement;
        return el.scrollWidth > el.clientWidth + 2;
      });
      expect(hasOverflow, `horizontal overflow at ${vp.name}`).toBeFalsy();
    });
  }
});
