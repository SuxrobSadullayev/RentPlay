import type { Metadata } from "next";
import { Suspense } from "react";
import { NotificationsList } from "@/components/notifications/notifications-list";
import { Skeleton } from "@/components/ui/skeleton";
import { getDictionary, getLocale } from "@/i18n/get-dictionary";
import { requireUser } from "@/lib/auth/session";

export async function generateMetadata(): Promise<Metadata> {
  const { dict } = await getDictionary();
  return { title: dict.notifications.title, robots: { index: false } };
}

/** Bildirishnomalar (TZ 15): bron holati o'zgarishlari va eslatmalar. */
export default async function NotificationsPage() {
  const { dict } = await getDictionary();
  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-10 sm:px-6">
      <h1 className="mb-6 text-3xl font-extrabold">{dict.notifications.title}</h1>
      <Suspense fallback={<Skeleton className="h-64 rounded-3xl" />}>
        <Content />
      </Suspense>
    </div>
  );
}

async function Content() {
  await requireUser(await getLocale(), "/notifications");
  return <NotificationsList />;
}
