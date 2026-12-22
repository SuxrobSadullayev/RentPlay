import type { Metadata } from "next";
import { Suspense } from "react";
import { BookingDetail } from "@/components/booking/booking-detail";
import { Skeleton } from "@/components/ui/skeleton";
import { getDictionary, getLocale } from "@/i18n/get-dictionary";
import { requireUser } from "@/lib/auth/session";

type Params = Promise<{ locale: string; id: string }>;

export async function generateMetadata(): Promise<Metadata> {
  const { dict } = await getDictionary();
  return { title: dict.bookings.detailTitle, robots: { index: false } };
}

/**
 * Bron sahifasi (TZ 9.4). Payme to'lovdan keyin shu manzilga qaytaradi (`/bookings/<id>`, til prefiksini proxy qo'shadi).
 * Boshqa odamning broni so'ralsa, backend 404 beradi — sahifa xato xabarini ko'rsatadi.
 */
export default function BookingPage({ params }: { params: Params }) {
  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6">
      <Suspense fallback={<Skeleton className="h-96 rounded-3xl" />}>
        <Content params={params} />
      </Suspense>
    </div>
  );
}

async function Content({ params }: { params: Params }) {
  const { id } = await params;
  const user = await requireUser(await getLocale(), `/bookings/${id}`);
  return <BookingDetail bookingId={id} userId={user.id} />;
}
