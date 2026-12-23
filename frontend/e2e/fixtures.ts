import { readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { expect, type APIRequestContext, type Browser, type BrowserContext, type Page } from "@playwright/test";
import uz from "../src/i18n/dictionaries/uz";

/** Matnlar lug'atdan: matn o'zgarsa test ham o'zi yangilanadi (tanlovchilar qattiq yozilmagan). */
export const t = uz;

export type Role = "renter" | "host" | "admin";

const PHONES: Record<Role, string | undefined> = {
  renter: process.env.E2E_RENTER_PHONE,
  host: process.env.E2E_HOST_PHONE,
  admin: process.env.E2E_ADMIN_PHONE,
};

/** Rol uchun test akkaunti (`.env.e2e`). Yo'q bo'lsa — null, test o'tkazib yuboriladi. */
export function account(role: Role): { phone: string; password: string } | null {
  const phone = PHONES[role];
  const password = process.env.E2E_PASSWORD;
  return phone && password ? { phone, password } : null;
}

/** Kirgan holat (cookie'lar) saqlanadigan fayl. Git'ga tushmaydi. */
export function authFile(role: Role): string {
  return `e2e/.auth/${role}.json`;
}

/**
 * Saqlangan sessiyani qayta ishlatish mumkinmi. Access token 15 daqiqa yashaydi. U eskirsa, sahifa refresh qiladi va
 * refresh token almashadi — fayldagi ESKI token bilan ochilgan keyingi kontekst esa backend'da "qayta ishlatish" deb
 * butun sessiyani yopadi. Shuning uchun holat faqat 5 daqiqagacha qayta ishlatiladi: 5 daqiqa + testlar (~3 daqiqa)
 * token muddatidan ancha qisqa, ya'ni yugurish davomida refresh bo'lmaydi. Qayta ishlatish login cheklovidan ham
 * asraydi (bitta telefonga 15 daqiqada 5 urinish).
 */
export function freshAuth(role: Role): boolean {
  try {
    return Date.now() - statSync(authFile(role)).mtimeMs < 5 * 60_000;
  } catch {
    return false;
  }
}

/** Telefon raqami formadagi ko'rinishda: +998 dan keyingi 9 raqam. */
export function localDigits(phone: string): string {
  return phone.replace(/\D/g, "").replace(/^998/, "");
}

/**
 * Ko'rinadigan skeleton'lar (yuklanayotgan joylar) yo'qolguncha kutadi — ma'lumot brauzerda yuklanadigan sahifalar
 * uchun. Faqat `:visible`: Next ichki o'tishda oldingi sahifani yashirin holda saqlab qoladi (React Activity).
 */
export async function settle(page: Page): Promise<void> {
  await page.waitForLoadState("load");
  await expect(page.locator('[data-slot="skeleton"]:visible')).toHaveCount(0, { timeout: 15_000 });
}

/** React sahifani "jonlantirguncha" (hydration) kutadi: React DOM tugunlariga `__reactFiber…` kalitini qo'shadi. */
export async function hydrated(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const header = document.querySelector("header");
    return header !== null && Object.keys(header).some((key) => key.startsWith("__reactFiber"));
  });
}

/**
 * CSP buzilishlari va kutilmagan JS xatolarini yig'adi. `addInitScript` sahifa skriptlaridan OLDIN ishlaydi
 * (brauzer uni CSP'siz qo'shadi), shuning uchun yuklanish paytidagi buzilishlar ham ushlanadi.
 */
export async function watchPage(page: Page): Promise<{ csp: () => Promise<string[]>; errors: string[] }> {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(() => {
    const store: string[] = [];
    Object.defineProperty(window, "__cspViolations", { value: store });
    document.addEventListener("securitypolicyviolation", (e) => store.push(`${e.violatedDirective} ${e.blockedURI}`));
  });
  return {
    csp: () => page.evaluate(() => (window as unknown as { __cspViolations?: string[] }).__cspViolations ?? []),
    errors,
  };
}

// `npm run e2e` frontend papkasidan ishga tushadi — axe-core o'sha yerdagi node_modules'dan olinadi.
const axeSource = readFileSync(createRequire(join(process.cwd(), "package.json")).resolve("axe-core/axe.min.js"), "utf8");

type AxeResult = { violations: { id: string; impact: string; help: string; nodes: { target: string[] }[] }[] };

/**
 * axe-core bilan WCAG 2.2 AA tekshiruvi. Skript DevTools protokoli orqali qo'shiladi (sahifa CSP'si unga
 * taalluqli emas), sahifaning o'zi o'zgarmaydi. Natija: "qoida — nechta element — birinchi element" ro'yxati.
 */
export async function axeViolations(page: Page): Promise<string[]> {
  await page.evaluate(axeSource);
  const result = await page.evaluate(
    () =>
      (window as unknown as { axe: { run: (ctx: Document, o: object) => Promise<AxeResult> } }).axe.run(document, {
        runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"] },
      }),
  );
  return result.violations.map((v) => `${v.id} (${v.impact}, ${v.nodes.length}): ${v.help} — ${v.nodes[0]?.target.join(" ")}`);
}

/**
 * BFF orqali to'g'ridan-to'g'ri so'rov (tayyorgarlik/tozalash uchun, UI'ni chetlab). GET bo'lmagan so'rovlar
 * CSRF tekshiruvidan o'tishi uchun `Origin` sarlavhasi kerak — brauzer uni o'zi qo'yadi, bu yerda qo'lda.
 */
export async function bff<T>(request: APIRequestContext, method: "GET" | "POST", path: string, data?: object): Promise<T> {
  const origin = new URL(process.env.E2E_BASE_URL ?? "http://localhost:3000").origin;
  const response = await request.fetch(`/api/backend${path}`, { method, data, headers: method === "GET" ? {} : { Origin: origin } });
  if (!response.ok()) throw new Error(`${method} ${path} → ${response.status()} ${await response.text()}`);
  return (await response.json()) as T;
}

/** Rol nomidan kirgan brauzer konteksti (bir testda ikki tomonni — masalan ijarachi va hostni — boshqarish uchun). */
export async function session(browser: Browser, role: Role): Promise<BrowserContext> {
  return browser.newContext({
    storageState: authFile(role),
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000",
    locale: "uz-UZ",
    timezoneId: "Asia/Tashkent",
  });
}

/** Toshkent bo'yicha bugungi sanadan `days` kun keyingi sana (YYYY-MM-DD). */
export function dayFromToday(days: number): string {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tashkent" }).format(new Date());
  const date = new Date(`${today}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
