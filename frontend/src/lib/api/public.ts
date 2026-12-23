import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { type CatalogFilters, toApiQuery } from "@/lib/catalog-params";
import { addDays, todayInTashkent } from "@/lib/dates";
import type { ModelSummary } from "@/lib/promo";
import { ApiError } from "./errors";
import { api, unwrap } from "./server";
import type { components } from "./schema";

export type City = components["schemas"]["CityOut"];
export type District = components["schemas"]["DistrictOut"];
export type ListingCard = components["schemas"]["ListingCardOut"];
export type ListingDetail = components["schemas"]["ListingPublicOut"];
export type DateRange = components["schemas"]["DateRange"];
export type Review = components["schemas"]["ReviewOut"];
export type ReviewsPage = components["schemas"]["ReviewsPage"];

/**
 * Hamma uchun bir xil (foydalanuvchiga bog'liq bo'lmagan) ma'lumotlar — serverda keshlanadi,
 * shuning uchun har bir tashrif backend'ga bormaydi. Funksiya argumentlari kesh kalitining bir qismi.
 * Backend ishlamasa sahifa qulamaydi: bo'sh natija qaytadi va u faqat bir necha soniya keshlanadi.
 */
export async function getCities(): Promise<City[]> {
  "use cache";
  cacheTag("locations");
  try {
    const cities = await unwrap(api.GET("/api/v1/locations/cities"));
    cacheLife("hours");
    return cities;
  } catch {
    cacheLife("seconds");
    return [];
  }
}

export async function getDistricts(cityId: string): Promise<District[]> {
  "use cache";
  cacheTag("locations");
  try {
    const districts = await unwrap(api.GET("/api/v1/locations/districts", { params: { query: { city_id: cityId } } }));
    cacheLife("hours");
    return districts;
  } catch {
    cacheLife("seconds");
    return [];
  }
}

export async function getNewestListings(limit: number): Promise<ListingCard[]> {
  "use cache";
  cacheTag("listings");
  try {
    const page = await unwrap(
      api.GET("/api/v1/listings", { params: { query: { sort: "newest", limit, offset: 0 } } }),
    );
    cacheLife("minutes");
    return page.items;
  } catch {
    cacheLife("seconds");
    return [];
  }
}

/** Bosh sahifa reklamasi: model bo'yicha faol e'lonlar soni va eng arzon narx (`GET /listings/models`). */
export async function getModelSummary(): Promise<ModelSummary[]> {
  "use cache";
  cacheTag("listings");
  try {
    const rows = await unwrap(api.GET("/api/v1/listings/models"));
    cacheLife("minutes");
    return rows;
  } catch {
    cacheLife("seconds");
    return [];
  }
}

export type CatalogResult = { ok: true; items: ListingCard[]; total: number } | { ok: false };

/** Katalog qidiruvi (TZ 5). Filtrlar allaqachon tozalangan (`parseCatalogParams`). */
export async function searchListings(filters: CatalogFilters): Promise<CatalogResult> {
  "use cache";
  cacheTag("listings");
  try {
    const page = await unwrap(api.GET("/api/v1/listings", { params: { query: toApiQuery(filters) } }));
    cacheLife("minutes");
    return { ok: true, items: page.items, total: page.total };
  } catch {
    cacheLife("seconds");
    return { ok: false };
  }
}

/** E'lon sahifasi (TZ 6). Topilmasa (yoki faol bo'lmasa — backend 404 beradi) `null`. */
export async function getListing(slug: string): Promise<ListingDetail | null> {
  "use cache";
  cacheTag("listings", `listing:${slug}`);
  try {
    const listing = await unwrap(api.GET("/api/v1/listings/{slug}", { params: { path: { slug } } }));
    cacheLife("minutes");
    return listing;
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 422)) {
      cacheLife("minutes");
      return null;
    }
    // Boshqa xatolar (backend ishlamayapti) keshlanmaydi — error.tsx ko'rsatiladi.
    throw error;
  }
}

/** Band kunlar: bugundan ~4 oy oldinga (kalendarda 2 oy + varaqlash uchun zaxira). */
export async function getBusyRanges(listingId: string): Promise<DateRange[]> {
  "use cache";
  cacheTag("availability", `availability:${listingId}`);
  const from = todayInTashkent();
  try {
    const calendar = await unwrap(
      api.GET("/api/v1/listings/{listing_id}/availability", {
        params: { path: { listing_id: listingId }, query: { from_date: from, to_date: addDays(from, 120) } },
      }),
    );
    // Bron bo'lishi bilan kalendar o'zgaradi — kesh qisqa.
    cacheLife("seconds");
    return calendar.busy;
  } catch {
    cacheLife("seconds");
    return [];
  }
}

export async function getListingReviews(listingId: string): Promise<ReviewsPage | null> {
  "use cache";
  cacheTag("reviews", `reviews:${listingId}`);
  try {
    const page = await unwrap(
      api.GET("/api/v1/listings/{listing_id}/reviews", {
        params: { path: { listing_id: listingId }, query: { limit: 10, offset: 0 } },
      }),
    );
    cacheLife("minutes");
    return page;
  } catch {
    cacheLife("seconds");
    return null;
  }
}

const SITEMAP_PAGE = 100; // backend maksimumi
const SITEMAP_MAX = 5_000; // bitta sitemap 50 000 tagacha; bundan oshsa — generateSitemaps bilan bo'linadi

/** sitemap.xml uchun faol e'lonlar (slug + e'lon qilingan sana). Soatiga bir marta yangilanadi. */
export async function getSitemapListings(): Promise<Pick<ListingCard, "slug" | "published_at">[]> {
  "use cache";
  cacheTag("listings");
  try {
    const all: Pick<ListingCard, "slug" | "published_at">[] = [];
    for (let offset = 0; offset < SITEMAP_MAX; offset += SITEMAP_PAGE) {
      const page = await unwrap(api.GET("/api/v1/listings", { params: { query: { limit: SITEMAP_PAGE, offset, sort: "newest" } } }));
      all.push(...page.items.map(({ slug, published_at }) => ({ slug, published_at })));
      if (offset + SITEMAP_PAGE >= page.total) break;
    }
    cacheLife("hours");
    return all;
  } catch {
    cacheLife("seconds");
    return [];
  }
}
