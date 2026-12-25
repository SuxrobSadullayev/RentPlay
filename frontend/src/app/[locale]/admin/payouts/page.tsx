import type { Metadata } from "next";
import { Suspense } from "react";
import { Payouts } from "@/components/admin/payouts";
import { Skeleton } from "@/components/ui/skeleton";
import { getDictionary, getLocale } from "@/i18n/get-dictionary";
import { requireAdmin } from "@/lib/auth/require-admin";

export async function generateMetadata(): Promise<Metadata> {
  const { dict } = await getDictionary();
  return { title: dict.admin.payouts.title };
}

/** Host'larga to'lovlar (TZ 10.4). */
export default function Page() {
  return (
    <Suspense fallback={<Skeleton className="h-96 rounded-3xl" />}>
      <Content />
    </Suspense>
  );
}

async function Content() {
  await requireAdmin(await getLocale(), "/admin/payouts");
  return <Payouts />;
}
