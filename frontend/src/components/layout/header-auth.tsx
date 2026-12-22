import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { getDictionary } from "@/i18n/get-dictionary";
import { localePath } from "@/i18n/paths";
import { getCurrentUser } from "@/lib/auth/session";
import { cn } from "@/lib/utils";
import { MobileNav } from "./mobile-nav";
import { UserMenu, type HeaderUser } from "./user-menu";

/**
 * Header'ning foydalanuvchiga bog'liq qismi. Cookie o'qigani uchun Suspense ichida render bo'ladi:
 * sahifaning qolgan qismi (logo, menyu) darhol ko'rinadi, bu qism esa ortidan keladi.
 * Client'ga to'liq UserOut emas, faqat kerakli 3 ta maydon uzatiladi.
 */
export async function HeaderAuth() {
  const [{ locale, dict }, user] = await Promise.all([getDictionary(), getCurrentUser()]);
  const headerUser: HeaderUser | null = user
    ? { firstName: user.first_name, lastName: user.last_name, phone: user.phone }
    : null;

  return (
    <>
      <div className="hidden items-center gap-2 md:flex">
        {headerUser ? (
          <UserMenu user={headerUser} />
        ) : (
          <>
            <Link
              href={localePath(locale, "/login")}
              className={cn(
                buttonVariants({ variant: "secondary" }),
                "group-data-[overlay=true]/header:bg-white/15 group-data-[overlay=true]/header:text-white group-data-[overlay=true]/header:hover:bg-white/25",
              )}
            >
              {dict.nav.login}
            </Link>
            <Link href={localePath(locale, "/register")} className={cn(buttonVariants())}>
              {dict.nav.register}
            </Link>
          </>
        )}
      </div>
      <div className="md:hidden">
        <MobileNav user={headerUser} />
      </div>
    </>
  );
}

/** Foydalanuvchi aniqlanguncha joy egallab turadi (sahifa "sakramasin"). */
export function HeaderAuthFallback() {
  return <div className="h-8 w-8 md:w-44" aria-hidden />;
}
