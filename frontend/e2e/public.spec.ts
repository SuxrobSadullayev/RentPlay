import { expect, test } from "@playwright/test";
import { hydrated, t, watchPage } from "./fixtures";

/** Mehmon ko'radigan asosiy yo'l: bosh sahifa → qidiruv → katalog → e'lon. Telefon o'lchamida ham ishlaydi. */

test("bosh sahifadan qidiruv katalogga filtr bilan olib boradi va e'lon ochiladi", async ({ page }) => {
  const watch = await watchPage(page);
  await page.goto("/uz");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

  const search = page.getByRole("search");
  await search.getByLabel(t.home.search.model).selectOption("PS5");
  await search.getByRole("button", { name: t.home.search.submit }).click();
  await page.waitForURL(/\/uz\/catalog\?.*console_model=PS5/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(t.catalog.title);

  // Filtrni olib tashlab, istalgan e'lonni ochamiz (bazada PS5 bo'lmasligi ham mumkin).
  await page.goto("/uz/catalog");
  const card = page.getByRole("main").getByRole("listitem").getByRole("link").first();
  const title = (await card.getByRole("heading", { level: 3 }).textContent())?.trim() ?? "";
  await card.click();
  await page.waitForURL(/\/uz\/listing\//);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
  // Mehmon bron qila olmaydi — kirishga yo'naltiriladi, keyin shu e'longa qaytadi.
  const loginLink = page.getByRole("link", { name: t.booking.loginToBook });
  await expect(loginLink).toHaveAttribute("href", /\/uz\/login\?next=%2Fuz%2Flisting%2F/);

  expect(watch.errors).toEqual([]);
  expect(await watch.csp()).toEqual([]);
});

test("til almashtirilganda o'sha sahifa rus tilida ochiladi", async ({ page }) => {
  await page.goto("/uz/faq");
  await page.getByRole("button", { name: `${t.nav.language}: UZ` }).click();
  await page.getByRole("menuitem", { name: "Русский" }).click();
  await page.waitForURL("**/ru/faq");
  await expect(page.locator("html")).toHaveAttribute("lang", "ru");
});

test("shaxsiy sahifa mehmonni kirishga yo'naltiradi va keyin qaytaradi", async ({ page }) => {
  await page.goto("/uz/bookings");
  await page.waitForURL("**/uz/login?next=%2Fuz%2Fbookings");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(t.auth.loginTitle);
});

test("noma'lum manzil — tilga mos 404 sahifasi", async ({ page }) => {
  await page.goto("/uz/bunday-sahifa-yoq");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(t.notFound.title);
  await expect(page).toHaveTitle(new RegExp(t.notFound.title));
  await expect(page.locator('meta[name="robots"]').first()).toHaveAttribute("content", /noindex/);
});

test("klaviatura: birinchi Tab — asosiy mazmunga o'tish havolasi", async ({ page, isMobile }) => {
  test.skip(isMobile, "telefonda klaviatura yo'q");
  await page.goto("/uz/catalog");
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: t.nav.skipToContent });
  await expect(skip).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("main#main")).toBeFocused();
});

test("bosh sahifadan ichki o'tishda header shaffof (oq matnli) bo'lib qolmaydi", async ({ page }) => {
  const transparent = "rgba(0, 0, 0, 0)";
  await page.goto("/uz");
  await hydrated(page);
  const header = page.getByRole("banner");
  await expect(header).toHaveCSS("background-color", transparent);

  // Ichki o'tish (router.push): Next bosh sahifani DOM'da yashirin saqlab qoladi — hero ham o'sha yerda.
  await page.getByRole("search").getByRole("button", { name: t.home.search.submit }).click();
  await page.waitForURL("**/uz/catalog");
  await expect(page.locator("[data-hero]")).toHaveCount(1);
  await expect(page.locator("[data-hero]")).toBeHidden();
  await expect(header).not.toHaveCSS("background-color", transparent);

  await page.goBack();
  await page.waitForURL(/\/uz$/);
  await expect(header).toHaveCSS("background-color", transparent);
});
