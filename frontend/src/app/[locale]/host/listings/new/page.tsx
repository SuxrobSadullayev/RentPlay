import type { Metadata } from "next";
import { Suspense } from "react";
import { ListingWizard } from "@/components/host/listing-wizard";
import { Skeleton } from "@/components/ui/skeleton";
import { getDictionary, getLocale } from "@/i18n/get-dictionary";
import { requireHost, cityOptions } from "@/lib/auth/require-host";

export async function generateMetadata(): Promise<Metadata> {
  const { dict } = await getDictionary();
  return { title: dict.hostListing.newTitle, robots: { index: false } };
}

/** Yangi e'lon (TZ 8, `/host/listings/new`). */
export default function NewListingPage() {
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
      <Suspense fallback={<Skeleton className="h-[32rem] rounded-3xl" />}>
        <Content />
      </Suspense>
    </div>
  );
}

async function Content() {
  const locale = await getLocale();
  await requireHost(locale, "/host/listings/new");
  return <ListingWizard listingId={null} initialStep="console" cities={await cityOptions(locale)} />;
}
