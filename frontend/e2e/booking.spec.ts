import { expect, test, type Page } from "@playwright/test";
import { account, bff, dayFromToday, session, settle, t, watchPage } from "./fixtures";

type HostListing = {
  id: string;
  slug: string;
  title: string;
  min_rental_days: number;
  pickup_available: boolean;
};
type Busy = { start_date: string; end_date: string };

const FROM_OFFSET = 180;
// Backend kalendarni bir so'rovda ko'pi bilan 186 kun beradi; 180 + 180 = 360 — bron ufqi (365 kun) ichida.
const SPAN = 180;

/** Band kunlarga tegmaydigan birinchi `length` kunlik oraliq (`FROM_OFFSET`dan `FROM_OFFSET + SPAN` gacha). */
function freeWindow(busy: Busy[], length: number): { start: string; end: string } {
  for (let offset = FROM_OFFSET; offset + length <= FROM_OFFSET + SPAN; offset++) {
    const start = dayFromToday(offset);
    const end = dayFromToday(offset + length - 1);
    if (!busy.some((b) => b.start_date <= end && b.end_date >= start)) return { start, end };
  }
  throw new Error("bo'sh oraliq topilmadi");
}

/** Bron sahifasi sarlavhasidagi holat nishoni (holatlar tarixida ham xuddi shu matn bor). */
function statusBadge(page: Page, status: keyof typeof t.bookings.statuses) {
  return page.getByRole("main").locator("header").getByText(t.bookings.statuses[status], { exact: true });
}

/**
 * Asosiy biznes oqimi ikki haqiqiy foydalanuvchi bilan (ikki alohida brauzer konteksti):
 * ijarachi bron so'raydi → chatga yozadi (to'lovgacha telefon yashiriladi, host buni WebSocket orqali sahifani
 * yangilamasdan ko'radi) → host tasdiqlaydi → ijarachi to'lovdan oldin bekor qiladi (kunlar bo'shaydi).
 * Oxirida bron baribir bekor qilinadi — baza toza qoladi (ijarachida kutilayotgan bronlar soni cheklangan).
 */
// Test yiqilsa yoki vaqti tugasa ham yaratilgan bron osilib qolmasin. `finally` bunga yaramaydi: vaqt tugaganda
// testning brauzer so'rovlari to'xtatiladi. `afterEach` esa o'z vaqti bilan, yangi kontekstda ishlaydi.
let leftover: string | null = null;
test.afterEach(async ({ browser }) => {
  if (!leftover) return;
  const context = await session(browser, "renter");
  await bff(context.request, "POST", `/bookings/${leftover}/cancel`, { reason: "e2e tozalash" }).catch(() => undefined);
  await context.close();
  leftover = null;
});

test("bron: so'rov → chat (kontakt yashirin, realtime) → host tasdiqlaydi → ijarachi bekor qiladi", async ({ browser }) => {
  test.skip(!account("renter") || !account("host"), "ijarachi va host akkauntlari berilmagan");
  test.setTimeout(120_000);

  const hostContext = await session(browser, "host");
  const renterContext = await session(browser, "renter");
  try {
    const listings = await bff<{ items: HostListing[] }>(hostContext.request, "GET", "/host/listings?status=ACTIVE&limit=100");
    const listing = listings.items.find((l) => l.pickup_available) ?? listings.items[0];
    test.skip(!listing, "hostda faol e'lon yo'q");
    if (!listing) return;

    const calendar = await bff<{ busy: Busy[] }>(
      renterContext.request,
      "GET",
      `/listings/${listing.id}/availability?from_date=${dayFromToday(FROM_OFFSET)}&to_date=${dayFromToday(FROM_OFFSET + SPAN)}`,
    );
    const { start, end } = freeWindow(calendar.busy, Math.max(listing.min_rental_days, 2));

    // 1. Ijarachi bron so'raydi.
    const renter = await renterContext.newPage();
    const renterWatch = await watchPage(renter);
    await renter.goto(`/uz/listing/${listing.slug}`);
    // Server HTML'idagi maydonga React "jonlanmasidan" (hydration) oldin ham yozib bo'ladi, lekin holat yangilanmaydi.
    // Narx (backend quote) chiqguncha qayta kiritamiz. Avval bo'shatamiz: React bir xil qiymatni "o'zgarish" deb sanamaydi.
    await expect(async () => {
      for (const [label, value] of [[t.catalog.dateFrom, start], [t.catalog.dateTo, end]] as const) {
        const input = renter.getByLabel(label, { exact: true });
        await input.fill("");
        await input.fill(value);
      }
      await expect(renter.getByText(t.booking.totalDue)).toBeVisible({ timeout: 3_000 });
    }).toPass({ timeout: 20_000 });
    if (!listing.pickup_available) await renter.getByLabel(t.booking.deliveryAddress).fill("Toshkent, Chilonzor 1-kvartal, 5-uy");
    await renter.getByRole("button", { name: t.booking.submit }).click();
    await renter.waitForURL(/\/uz\/bookings\/[0-9a-f-]{36}$/);
    const bookingId = renter.url().split("/").pop() ?? "";
    leftover = bookingId;
    await expect(statusBadge(renter, "PENDING_HOST")).toBeVisible();

    // 2. Chat: ijarachi ochadi, host o'sha suhbatni ochib turadi.
    await renter.getByRole("button", { name: t.chat.writeToChat }).click();
    await renter.waitForURL(/\/uz\/messages\/[0-9a-f-]{36}$/);
    const host = await hostContext.newPage();
    const hostWatch = await watchPage(host);
    await host.goto(new URL(renter.url()).pathname);
    await settle(host);

    // To'lovgacha telefon raqami yashiriladi (backend masking.py) — asl raqam hech kimga yetib bormaydi.
    const marker = `e2e-${Math.random().toString(36).slice(2, 8)}`;
    await renter.getByLabel(t.chat.placeholder).fill(`Salom (${marker}), raqamim +998 90 123 45 67`);
    await renter.getByLabel(t.chat.placeholder).press("Enter");
    const renterLog = renter.getByRole("log");
    await expect(renterLog.getByText(marker)).toContainText("[kontakt yashirildi]");
    await expect(renterLog.getByText(t.chat.masked)).toBeVisible();

    const hostMessage = host.getByRole("log").getByText(marker); // sahifa yangilanmaydi — WebSocket orqali keladi
    await expect(hostMessage).toContainText("[kontakt yashirildi]");
    await expect(host.getByRole("log")).not.toContainText("123 45 67");

    // 3. Host tasdiqlaydi.
    await host.goto(`/uz/bookings/${bookingId}`);
    await host.getByRole("button", { name: t.bookings.approve, exact: true }).click();
    await expect(statusBadge(host, "HOST_APPROVED")).toBeVisible();

    // 4. Ijarachi to'lovdan oldin bekor qiladi (tasdiqlash oynasi orqali).
    await renter.goto(`/uz/bookings/${bookingId}`);
    await expect(statusBadge(renter, "HOST_APPROVED")).toBeVisible();
    await renter.getByRole("button", { name: t.bookings.cancel }).click();
    const dialog = renter.getByRole("dialog");
    await expect(dialog).toContainText(t.bookings.cancelConfirm);
    await dialog.getByRole("button", { name: t.bookings.confirm }).click();
    await expect(statusBadge(renter, "CANCELLED")).toBeVisible();
    leftover = null;

    // Kunlar yana bo'sh (bron bekor bo'lganda backend ularni bo'shatadi).
    const after = await bff<{ busy: Busy[] }>(
      renterContext.request,
      "GET",
      `/listings/${listing.id}/availability?from_date=${start}&to_date=${end}`,
    );
    expect(after.busy).toEqual([]);

    expect(renterWatch.errors).toEqual([]);
    expect(hostWatch.errors).toEqual([]);
    expect(await renterWatch.csp()).toEqual([]);
    expect(await hostWatch.csp()).toEqual([]);
  } finally {
    await hostContext.close();
    await renterContext.close();
  }
});
