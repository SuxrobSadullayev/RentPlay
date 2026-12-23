import type { Metadata } from "next";
import { Suspense } from "react";
import { PasswordCard } from "@/components/account/password-card";
import { ProfileCard } from "@/components/account/profile-card";
import { SessionsCard } from "@/components/account/sessions-card";
import { TelegramCard } from "@/components/account/telegram-card";
import { LogoutButton } from "@/components/auth/logout-button";
import { Skeleton } from "@/components/ui/skeleton";
import { getDictionary, getLocale } from "@/i18n/get-dictionary";
import { requireUser } from "@/lib/auth/session";

export async function generateMetadata(): Promise<Metadata> {
  const { dict } = await getDictionary();
  return { title: dict.account.title, robots: { index: false } };
}

/** Hisob sahifasi (TZ 3.2: Profile, Settings). Bronlar, sevimlilar va boshqalar keyingi bosqichlarda qo'shiladi. */
export default async function AccountPage() {
  const { dict } = await getDictionary();
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
      <h1 className="mb-6 text-3xl font-bold">{dict.account.title}</h1>
      <Suspense fallback={<AccountSkeleton />}>
        <AccountContent />
      </Suspense>
    </div>
  );
}

async function AccountContent() {
  const user = await requireUser(await getLocale(), "/account");
  return (
    <div className="grid gap-6">
      <ProfileCard user={user} />
      <PasswordCard hasPassword={user.has_password} />
      <TelegramCard />
      <SessionsCard />
      <LogoutButton className="justify-self-start" />
    </div>
  );
}

function AccountSkeleton() {
  return (
    <div className="grid gap-6">
      <Skeleton className="h-80" />
      <Skeleton className="h-48" />
    </div>
  );
}
