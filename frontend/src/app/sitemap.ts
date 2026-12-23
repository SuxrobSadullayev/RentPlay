import type { MetadataRoute } from "next";
import { locales } from "@/i18n/config";
import { localePath } from "@/i18n/paths";
import { getSitemapListings } from "@/lib/api/public";
import { SITE_URL } from "@/lib/site";

/** Ochiq sahifalar: har biri ikki tilda, hreflang havolalari bilan. */
const PAGES: { path: string; priority: number; changeFrequency: MetadataRoute.Sitemap[number]["changeFrequency"] }[] = [
  { path: "/", priority: 1, changeFrequency: "daily" },
  { path: "/catalog", priority: 0.9, changeFrequency: "hourly" },
  { path: "/host", priority: 0.6, changeFrequency: "monthly" },
  { path: "/faq", priority: 0.5, changeFrequency: "monthly" },
  { path: "/terms", priority: 0.2, changeFrequency: "yearly" },
  { path: "/privacy", priority: 0.2, changeFrequency: "yearly" },
];

function entry(path: string, extra: Omit<MetadataRoute.Sitemap[number], "url" | "alternates">): MetadataRoute.Sitemap {
  const languages = Object.fromEntries(locales.map((l) => [l, `${SITE_URL}${localePath(l, path)}`]));
  return locales.map((locale) => ({ url: `${SITE_URL}${localePath(locale, path)}`, alternates: { languages }, ...extra }));
}

/**
 * sitemap.xml (TZ 18): statik sahifalar + barcha faol e'lonlar. E'lonlar ro'yxati keshlanadi (`getSitemapListings`),
 * shuning uchun qidiruv robotlari har kirganda backend'ni yuklamaydi.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const listings = await getSitemapListings();
  return [
    ...PAGES.flatMap(({ path, ...extra }) => entry(path, extra)),
    ...listings.flatMap((l) =>
      entry(`/listing/${l.slug}`, { lastModified: l.published_at ?? undefined, changeFrequency: "weekly", priority: 0.7 }),
    ),
  ];
}
