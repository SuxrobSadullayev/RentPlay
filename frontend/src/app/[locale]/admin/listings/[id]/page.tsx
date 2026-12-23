import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ListingDetail } from "@/components/admin/listing-detail";
import { Skeleton } from "@/components/ui/skeleton";
import { getDictionary, getLocale } from "@/i18n/get-dictionary";
import { isUuid } from "@/lib/admin";
import { requireAdmin } from "@/lib/auth/require-admin";

type Params = Promise<{ locale: string; id: string }>;

export async function generateMetadata(): Promise<Metadata> {
  const { dict } = await getDictionary();
  return { title: dict.admin.listings.title };
}

/** E'lonni ko'rish va moderatsiya (TZ 16.3). */
export default function Page({ params }: { params: Params }) {
  return (
    <Suspense fallback={<Skeleton className="h-96 rounded-3xl" />}>
      <Content params={params} />
    </Suspense>
  );
}

async function Content({ params }: { params: Params }) {
  const [{ id }, locale] = await Promise.all([params, getLocale()]);
  const actor = await requireAdmin(locale, `/admin/listings/${id}`);
  if (!isUuid(id)) notFound();
  return <ListingDetail listingId={id} actorId={actor.id} />;
}
