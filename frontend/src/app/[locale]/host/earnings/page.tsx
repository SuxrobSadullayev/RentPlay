import type { Metadata } from "next";
import { Suspense } from "react";
import { Earnings } from "@/components/host/earnings";
import { Skeleton } from "@/components/ui/skeleton";
import { getDictionary, getLocale } from "@/i18n/get-dictionary";
import { requireHost } from "@/lib/auth/require-host";

export async function generateMetadata(): Promise<Metadata> {
  const { dict } = await getDictionary();
  return { title: dict.earnings.title, robots: { index: false } };
}

/** Host daromadi (TZ 10.4, `/host/earnings`). */
export default function EarningsPage() {
  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-10 sm:px-6">
      <Suspense fallback={<Skeleton className="h-96 rounded-3xl" />}>
        <Content />
      </Suspense>
    </div>
  );
}

async function Content() {
  await requireHost(await getLocale(), "/host/earnings");
  return <Earnings />;
}
