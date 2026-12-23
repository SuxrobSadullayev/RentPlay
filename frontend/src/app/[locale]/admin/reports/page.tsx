import type { Metadata } from "next";
import { Suspense } from "react";
import { ReportsList } from "@/components/admin/reports-list";
import { Skeleton } from "@/components/ui/skeleton";
import { getDictionary, getLocale } from "@/i18n/get-dictionary";
import { requireAdmin } from "@/lib/auth/require-admin";

export async function generateMetadata(): Promise<Metadata> {
  const { dict } = await getDictionary();
  return { title: dict.admin.reports.title };
}

/** Chat shikoyatlari navbati (TZ 13, 16.2). */
export default function Page() {
  return (
    <Suspense fallback={<Skeleton className="h-96 rounded-3xl" />}>
      <Content />
    </Suspense>
  );
}

async function Content() {
  const actor = await requireAdmin(await getLocale(), "/admin/reports");
  return <ReportsList actorId={actor.id} />;
}
