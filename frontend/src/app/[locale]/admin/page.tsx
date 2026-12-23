import type { Metadata } from "next";
import { Suspense } from "react";
import { AdminDashboard } from "@/components/admin/admin-dashboard";
import { Skeleton } from "@/components/ui/skeleton";
import { getDictionary, getLocale } from "@/i18n/get-dictionary";
import { requireAdmin } from "@/lib/auth/require-admin";

export async function generateMetadata(): Promise<Metadata> {
  const { dict } = await getDictionary();
  // Layout'dagi sarlavha shabloni faqat ichki sahifalarga ta'sir qiladi, shuning uchun bu yerda to'liq nom.
  return { title: dict.admin.metaTitle };
}

/** Admin dashboard (TZ 16.1). Ma'lumot brauzerda BFF orqali yuklanadi — serverda keshlanmaydi. */
export default function AdminHomePage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 rounded-3xl" />}>
      <Content />
    </Suspense>
  );
}

async function Content() {
  await requireAdmin(await getLocale(), "/admin");
  return <AdminDashboard />;
}
