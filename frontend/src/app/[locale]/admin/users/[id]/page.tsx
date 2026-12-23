import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { UserDetail } from "@/components/admin/user-detail";
import { Skeleton } from "@/components/ui/skeleton";
import { getDictionary, getLocale } from "@/i18n/get-dictionary";
import { requireAdmin } from "@/lib/auth/require-admin";

type Params = Promise<{ locale: string; id: string }>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function generateMetadata(): Promise<Metadata> {
  const { dict } = await getDictionary();
  return { title: dict.admin.users.title };
}

/** Foydalanuvchi profili (TZ 16.2): holat, bloklash, admin roli, amallar tarixi. */
export default function AdminUserPage({ params }: { params: Params }) {
  return (
    <Suspense fallback={<Skeleton className="h-96 rounded-3xl" />}>
      <Content params={params} />
    </Suspense>
  );
}

async function Content({ params }: { params: Params }) {
  const [{ id }, locale] = await Promise.all([params, getLocale()]);
  const actor = await requireAdmin(locale, `/admin/users/${id}`);
  // Noto'g'ri ID backend'ga 422 bo'lib bormasin — darhol 404.
  if (!UUID.test(id)) notFound();
  return <UserDetail userId={id} actor={{ id: actor.id, roles: actor.roles }} />;
}
