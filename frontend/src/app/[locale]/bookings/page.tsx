import type { Metadata } from "next";
import { Suspense } from "react";
import { BookingsList } from "@/components/booking/bookings-list";
import { Skeleton } from "@/components/ui/skeleton";
import { getDictionary, getLocale } from "@/i18n/get-dictionary";
import { requireUser } from "@/lib/auth/session";

export async function generateMetadata(): Promise<Metadata> {
  const { dict } = await getDictionary();
  return { title: dict.bookings.metaTitle, robots: { index: false } };
}

/** Mening bronlarim (TZ 3.2). Ro'yxat brauzerda (BFF orqali) yuklanadi — amallardan keyin darhol yangilanadi. */
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function BookingsPage({ searchParams }: { searchParams: SearchParams }) {
  const { dict } = await getDictionary();
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
      <h1 className="mb-6 text-3xl font-extrabold">{dict.bookings.title}</h1>
      <Suspense fallback={<Skeleton className="h-64 rounded-3xl" />}>
        <Content searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

/** `?as=host` — host panelidagi "Bron so'rovlari" havolasi menga kelgan so'rovlar bo'limini ochadi. */
async function Content({ searchParams }: { searchParams: SearchParams }) {
  const [user, query] = await Promise.all([requireUser(await getLocale(), "/bookings"), searchParams]);
  return <BookingsList isHost={user.roles.includes("HOST")} initialParty={query.as === "host" ? "HOST" : "RENTER"} />;
}
