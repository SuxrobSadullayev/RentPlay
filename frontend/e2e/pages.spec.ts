import { expect, test, type Page } from "@playwright/test";
import { account, authFile, axeViolations, settle, t, watchPage, type Role } from "./fixtures";

/**
 * Har sahifa uchun uchta tekshiruv: accessibility (axe-core, WCAG 2.2 AA — F9c), CSP buzilishi yo'q (F9a) va
 * brauzerda JS xatosi yo'q. Yangi sahifa qo'shilsa — shu ro'yxatga ham qo'shing.
 */
async function audit(page: Page, path: string): Promise<void> {
  const watch = await watchPage(page);
  await page.goto(path);
  await settle(page);
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  // CSP va JS xatolari axe'dan OLDIN olinadi: axe xabar shablonlari uchun `new Function` ishlatadi va production CSP uni
  // (to'g'ri ravishda) bloklaydi — bu saytning emas, test vositasining buzilishi.
  expect(await watch.csp(), `CSP: ${path}`).toEqual([]);
  expect([...watch.errors], `JS: ${path}`).toEqual([]);
  expect(await axeViolations(page), `axe: ${path}`).toEqual([]);
}

const PAGES: Record<"guest" | Role, string[]> = {
  guest: ["/uz", "/ru", "/uz/catalog", "/uz/faq", "/uz/terms", "/uz/privacy", "/uz/host", "/uz/login", "/uz/register", "/uz/forgot-password", "/uz/yoq-sahifa"],
  renter: ["/uz/account", "/uz/bookings", "/uz/messages", "/uz/notifications", "/ru/bookings"],
  host: ["/uz/host", "/uz/host/listings/new", "/uz/bookings?as=host"],
  admin: [
    "/uz/admin",
    "/uz/admin/users",
    "/uz/admin/listings",
    "/uz/admin/reviews",
    "/uz/admin/reports",
    "/uz/admin/bookings",
    "/uz/admin/payments",
    "/uz/admin/disputes",
  ],
};

test.describe("mehmon", () => {
  for (const path of PAGES.guest) test(path, ({ page }) => audit(page, path));

  test("katalogdagi birinchi e'lon", async ({ page }) => {
    await page.goto("/uz/catalog");
    const href = await page.getByRole("main").getByRole("listitem").getByRole("link").first().getAttribute("href");
    test.skip(!href, "katalog bo'sh");
    if (href) await audit(page, href);
  });
});

for (const role of ["renter", "host", "admin"] as const) {
  test.describe(role, () => {
    test.skip(!account(role), `${role} akkaunti berilmagan`);
    test.use({ storageState: authFile(role) });
    for (const path of PAGES[role]) test(path, ({ page }) => audit(page, path));
  });
}

test.describe("kirish huquqi", () => {
  test.skip(!account("renter"), "ijarachi akkaunti berilmagan");
  test.use({ storageState: authFile("renter") });

  test("oddiy foydalanuvchiga admin panel mavjud emas (404, yo'naltirish emas)", async ({ page }) => {
    await page.goto("/uz/admin/users");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(t.notFound.title);
    expect(new URL(page.url()).pathname).toBe("/uz/admin/users");
  });
});

test.describe("admin", () => {
  test.skip(!account("admin"), "admin akkaunti berilmagan");
  test.use({ storageState: authFile("admin") });

  test("dashboard va menyu", async ({ page }) => {
    await page.goto("/uz/admin");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(t.admin.dashboard.title);
    const nav = page.getByRole("navigation", { name: t.admin.nav.label });
    await nav.getByRole("link", { name: t.admin.nav.users }).click();
    await page.waitForURL("**/uz/admin/users");
    await settle(page);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(t.admin.users.title);
  });
});
