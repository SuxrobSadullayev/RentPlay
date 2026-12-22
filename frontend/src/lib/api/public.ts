import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { api, unwrap } from "./server";
import type { components } from "./schema";

export type City = components["schemas"]["CityOut"];
export type ListingCard = components["schemas"]["ListingCardOut"];

/**
 * Hamma uchun bir xil (foydalanuvchiga bog'liq bo'lmagan) ma'lumotlar — serverda keshlanadi,
 * shuning uchun har bir tashrif backend'ga bormaydi.
 * Backend ishlamasa sahifa qulamaydi: bo'sh ro'yxat qaytadi va u faqat bir necha soniya keshlanadi.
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
