import type { Metadata } from "next";
import { Suspense } from "react";
import { ListingWizard } from "@/components/host/listing-wizard";
import { Skeleton } from "@/components/ui/skeleton";
import { getDictionary, getLocale } from "@/i18n/get-dictionary";
import { isStep } from "@/lib/host-listings";
import { cityOptions, requireHost } from "@/lib/auth/require-host";

type Params = Promise<{ locale: string; id: string }>;
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export async function generateMetadata(): Promise<Metadata> {
  const { dict } = await getDictionary();
  return { title: dict.hostListing.editTitle, robots: { index: false } };
}

/** E'lonni tahrirlash. `?step=photos` kabi parametr qaysi qadam ochilishini aytadi. Begona e'lon → backend 404. */
export default function EditListingPage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
      <Suspense fallback={<Skeleton className="h-[32rem] rounded-3xl" />}>
        <Content params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Content({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const [{ id }, query, locale] = await Promise.all([params, searchParams, getLocale()]);
  await requireHost(locale, `/host/listings/${id}`);
  const step = typeof query.step === "string" && isStep(query.step) ? query.step : "console";
  return <ListingWizard listingId={id} initialStep={step} cities={await cityOptions(locale)} />;
}
