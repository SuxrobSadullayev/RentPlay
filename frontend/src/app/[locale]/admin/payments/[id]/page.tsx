import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PaymentDetail } from "@/components/admin/payment-detail";
import { Skeleton } from "@/components/ui/skeleton";
import { getDictionary, getLocale } from "@/i18n/get-dictionary";
import { isUuid } from "@/lib/admin";
import { requireAdmin } from "@/lib/auth/require-admin";

type Params = Promise<{ locale: string; id: string }>;

export async function generateMetadata(): Promise<Metadata> {
  const { dict } = await getDictionary();
  return { title: dict.admin.payments.title };
}

/** To'lov va provayder so'rovlari jurnali (TZ 16.4). */
export default function Page({ params }: { params: Params }) {
  return (
    <Suspense fallback={<Skeleton className="h-96 rounded-3xl" />}>
      <Content params={params} />
    </Suspense>
  );
}

async function Content({ params }: { params: Params }) {
  const [{ id }, locale] = await Promise.all([params, getLocale()]);
  await requireAdmin(locale, `/admin/payments/${id}`);
  if (!isUuid(id)) notFound();
  return <PaymentDetail paymentId={id} />;
}
