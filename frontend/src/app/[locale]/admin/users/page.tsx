import type { Metadata } from "next";
import { Suspense } from "react";
import { UsersList } from "@/components/admin/users-list";
import { Skeleton } from "@/components/ui/skeleton";
import { getDictionary, getLocale } from "@/i18n/get-dictionary";
import { requireAdmin } from "@/lib/auth/require-admin";

export async function generateMetadata(): Promise<Metadata> {
  const { dict } = await getDictionary();
  return { title: dict.admin.users.title };
}

/** Foydalanuvchilar (TZ 16.2). Filtrlar URL'da: `?q=&status=&role=&page=`. */
export default function AdminUsersPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 rounded-3xl" />}>
      <Content />
    </Suspense>
  );
}

async function Content() {
  await requireAdmin(await getLocale(), "/admin/users");
  return <UsersList />;
}
