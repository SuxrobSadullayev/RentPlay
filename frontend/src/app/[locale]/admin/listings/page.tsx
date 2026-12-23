import type { Metadata } from "next";
import { Suspense } from "react";
import { ListingsList } from "@/components/admin/listings-list";
import { Skeleton } from "@/components/ui/skeleton";
import { getDictionary, getLocale } from "@/i18n/get-dictionary";
import { requireAdmin } from "@/lib/auth/require-admin";

export async function generateMetadata(): Promise<Metadata> {
  const { dict } = await getDictionary();
  return { title: dict.admin.listings.title };
}

/** E'lonlar (TZ 16.3): moderatsiya navbati va barcha e'lonlar. Filtrlar URL'da. */
export default function Page() {
  return (
    <Suspense fallback={<Skeleton className="h-96 rounded-3xl" />}>
      <Content />
    </Suspense>
  );
}

async function Content() {
  await requireAdmin(await getLocale(), "/admin/listings");
  return <ListingsList />;
}
