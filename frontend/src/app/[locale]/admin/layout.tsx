import type { Metadata } from "next";
import { Suspense } from "react";
import { AdminNav } from "@/components/admin/admin-nav";
import { Skeleton } from "@/components/ui/skeleton";
import { getDictionary } from "@/i18n/get-dictionary";
import { isStaff, isSuperAdmin } from "@/lib/admin";
import { getCurrentUser } from "@/lib/auth/session";

export async function generateMetadata(): Promise<Metadata> {
  const { dict } = await getDictionary();
  return { title: { default: dict.admin.metaTitle, template: `%s · ${dict.admin.metaTitle} — ${dict.meta.siteName}` }, robots: { index: false } };
}

/**
 * Admin paneli (TZ 16). Chapda menyu, o'ngda sahifa. Ruxsat har sahifada alohida tekshiriladi (`requireAdmin`):
 * layout sahifalar orasida o'tganda qayta render bo'lmaydi, shuning uchun himoyani unga ishonib bo'lmaydi.
 */
export default function AdminLayout({ children }: LayoutProps<"/[locale]/admin">) {
  return (
    <div className="mx-auto grid w-full max-w-7xl gap-6 px-4 py-8 sm:px-6 lg:grid-cols-[13rem_minmax(0,1fr)]">
      <Suspense fallback={<Skeleton className="h-12 rounded-2xl lg:h-72" />}>
        <Nav />
      </Suspense>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

async function Nav() {
  const user = await getCurrentUser();
  if (!user || !isStaff(user.roles)) return null;
  return <AdminNav superAdmin={isSuperAdmin(user.roles)} />;
}
