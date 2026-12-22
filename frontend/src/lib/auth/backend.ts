import "server-only";
import { env } from "@/lib/env";
import type { TokenPair } from "./cookies";

/**
 * Next.js serveridan backend'ga "xom" so'rov (BFF ichki qismi).
 *
 * Backend sessiya ro'yxatida qurilma va IP'ni ko'rsatadi, login rate limit esa IP bo'yicha ishlaydi.
 * Backend endi brauzerni emas, Next.js serverini ko'radi — shuning uchun haqiqiy mijoz ma'lumotini
 * sarlavhalarda uzatamiz.
 *
 * IP faqat TRUST_PROXY_HEADERS=true bo'lsa uzatiladi: Next.js X-Forwarded-For'ni o'zi tekshirmaydi,
 * mijoz yuborgan qiymatni o'zgarishsiz beradi. Uni faqat nginx qayta yozgan bo'lsa ishonish mumkin
 * (nginx: `proxy_set_header X-Forwarded-For $remote_addr`); shunda OXIRGI qiymat — nginx yozgani.
 */
export type ClientHeaders = { userAgent: string | null; forwardedFor: string | null };

export function clientHeaders(headers: Headers): ClientHeaders {
  if (!env.TRUST_PROXY_HEADERS) return { userAgent: headers.get("user-agent"), forwardedFor: null };
  const chain = headers.get("x-forwarded-for");
  const last = chain?.split(",").map((s) => s.trim()).filter(Boolean).at(-1) ?? null;
  return { userAgent: headers.get("user-agent"), forwardedFor: last };
}

export async function backendFetch(
  path: string,
  init: { method?: string; body?: BodyInit | null; contentType?: string | null; accessToken?: string | null; client?: ClientHeaders },
): Promise<Response> {
  const headers = new Headers({ Accept: "application/json" });
  if (init.contentType) headers.set("Content-Type", init.contentType);
  if (init.accessToken) headers.set("Authorization", `Bearer ${init.accessToken}`);
  if (init.client?.userAgent) headers.set("User-Agent", init.client.userAgent);
  if (init.client?.forwardedFor) headers.set("X-Forwarded-For", init.client.forwardedFor);

  return fetch(new URL(path, env.API_ORIGIN), {
    method: init.method ?? "GET",
    headers,
    body: init.body ?? null,
    // Backend boshqa manzilga yo'naltirsa, token bilan birga ketmasin.
    redirect: "manual",
    cache: "no-store",
  });
}

/**
 * Bir vaqtda kelgan yangilash so'rovlarini BITTAGA birlashtirish.
 *
 * Backend refresh token'ni har safar almashtiradi va ESKI token qayta kelsa, buni o'g'irlik deb
 * hisoblab sessiyani butunlay yopadi. Sahifa ochilganda bir nechta so'rov bir paytda "token eskirdi"
 * deb yangilashga urinsa, ikkinchisi foydalanuvchini tizimdan chiqarib yuborardi. Shuning uchun
 * bir xil refresh token uchun bitta Promise ishlatiladi va natija qisqa vaqt eslab qolinadi.
 * (Bitta Next.js jarayoni ichida ishlaydi; bir nechta instansiyada sticky session yoki umumiy kesh kerak.)
 */
export type RefreshResult =
  | { ok: true; tokens: TokenPair }
  // invalid — sessiya haqiqatan tugagan/yopilgan: cookie'larni o'chirish kerak.
  // unavailable — backend javob bermadi: foydalanuvchini chiqarib yubormaymiz, keyin qayta urinamiz.
  | { ok: false; reason: "invalid" | "unavailable" };

const inflight = new Map<string, Promise<RefreshResult>>();
const RESULT_TTL_MS = 10_000;

export function refreshTokens(refreshToken: string, client?: ClientHeaders): Promise<RefreshResult> {
  const existing = inflight.get(refreshToken);
  if (existing) return existing;

  const promise = (async (): Promise<RefreshResult> => {
    try {
      const response = await backendFetch("/api/v1/auth/refresh", {
        method: "POST",
        contentType: "application/json",
        body: JSON.stringify({ refresh_token: refreshToken }),
        client,
      });
      if (response.status === 401 || response.status === 422) return { ok: false, reason: "invalid" };
      if (!response.ok) return { ok: false, reason: "unavailable" };
      return { ok: true, tokens: (await response.json()) as TokenPair };
    } catch {
      return { ok: false, reason: "unavailable" };
    }
  })();

  inflight.set(refreshToken, promise);
  // "unavailable" natijasi eslab qolinmaydi: keyingi so'rov darhol qayta urinsin.
  void promise.then((result) => {
    if (!result.ok && result.reason === "unavailable") inflight.delete(refreshToken);
  });
  setTimeout(() => inflight.delete(refreshToken), RESULT_TTL_MS).unref?.();
  return promise;
}
