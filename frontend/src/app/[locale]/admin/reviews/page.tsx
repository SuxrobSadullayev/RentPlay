import type { Metadata } from "next";
import { Suspense } from "react";
import { ReviewsList } from "@/components/admin/reviews-list";
import { Skeleton } from "@/components/ui/skeleton";
import { getDictionary, getLocale } from "@/i18n/get-dictionary";
import { requireAdmin } from "@/lib/auth/require-admin";

export async function generateMetadata(): Promise<Metadata> {
  const { dict } = await getDictionary();
  return { title: dict.admin.reviews.title };
}

/** Sharhlar moderatsiyasi (TZ 14, 16.3). */
export default function Page() {
  return (
    <Suspense fallback={<Skeleton className="h-96 rounded-3xl" />}>
      <Content />
    </Suspense>
  );
}

async function Content() {
  const actor = await requireAdmin(await getLocale(), "/admin/reviews");
  return <ReviewsList actorId={actor.id} />;
}
