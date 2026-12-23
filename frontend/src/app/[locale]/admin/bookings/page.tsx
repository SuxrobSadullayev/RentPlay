import type { Metadata } from "next";
import { Suspense } from "react";
import { BookingsList } from "@/components/admin/bookings-list";
import { Skeleton } from "@/components/ui/skeleton";
import { getDictionary, getLocale } from "@/i18n/get-dictionary";
import { requireAdmin } from "@/lib/auth/require-admin";

export async function generateMetadata(): Promise<Metadata> {
  const { dict } = await getDictionary();
  return { title: dict.admin.bookings.title };
}

/** Bronlar (TZ 16.4): holat, sana, foydalanuvchi va e'lon bo'yicha filtr (URL'da). */
export default function Page() {
  return (
    <Suspense fallback={<Skeleton className="h-96 rounded-3xl" />}>
      <Content />
    </Suspense>
  );
}

async function Content() {
  await requireAdmin(await getLocale(), "/admin/bookings");
  return <BookingsList />;
}
