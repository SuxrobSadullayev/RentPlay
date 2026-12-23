import { BadgeCheckIcon, CalendarCheckIcon, WalletIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { BecomeHostButton } from "@/components/host/become-host-button";
import { HostDashboard } from "@/components/host/host-dashboard";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { getDictionary } from "@/i18n/get-dictionary";
import { localeAlternates, localePath } from "@/i18n/paths";
import { getCurrentUser, type CurrentUser } from "@/lib/auth/session";

export async function generateMetadata(): Promise<Metadata> {
  const { locale, dict } = await getDictionary();
  return { title: dict.host.metaTitle, description: dict.host.landingText, alternates: localeAlternates(locale, "/host") };
}

/**
 * "Ijaraga berish" (TZ 3.3). Bitta manzil, uch xil ko'rinish:
 *   mehmon → tanishtiruv + ro'yxatdan o'tish; oddiy foydalanuvchi → tanishtiruv + "host bo'lish"; host → panel.
 */
export default function HostPage() {
  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-10 sm:px-6">
      <Suspense fallback={<Skeleton className="h-96 rounded-3xl" />}>
        <Content />
      </Suspense>
    </div>
  );
}

async function Content() {
  const user = await getCurrentUser();
  if (user?.roles.includes("HOST")) return <HostDashboard />;
  return <Landing user={user} />;
}

const ICONS = [<WalletIcon key="w" />, <BadgeCheckIcon key="b" />, <CalendarCheckIcon key="c" />];

async function Landing({ user }: { user: CurrentUser | null }) {
  const { locale, dict } = await getDictionary();
  const t = dict.host;
  const next = encodeURIComponent(localePath(locale, "/host"));
  return (
    <div className="grid gap-10">
      <section className="rounded-[2rem] bg-gradient-to-br from-[#0a1f6e] to-primary px-6 py-12 text-white shadow-sm sm:px-12">
        <h1 className="max-w-2xl text-3xl leading-tight font-extrabold sm:text-4xl">{t.landingTitle}</h1>
        <p className="mt-4 max-w-2xl text-white/80">{t.landingText}</p>
        <div className="mt-8 flex flex-wrap gap-3">
          {user ? (
            <BecomeHostButton />
          ) : (
            <>
              <Link href={`${localePath(locale, "/register")}?next=${next}`} className={buttonVariants({ size: "lg", variant: "secondary" })}>
                {t.registerCta}
              </Link>
              <Link
                href={`${localePath(locale, "/login")}?next=${next}`}
                className={buttonVariants({ size: "lg", variant: "ghost", className: "text-white hover:bg-white/15 hover:text-white" })}
              >
                {t.loginCta}
              </Link>
            </>
          )}
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-3">
        {t.benefits.map((b, i) => (
          <div key={b.title} className="rounded-3xl border bg-white p-6 shadow-sm">
            <span className="flex size-11 items-center justify-center rounded-2xl bg-primary/10 text-primary [&_svg]:size-5" aria-hidden>
              {ICONS[i]}
            </span>
            <h2 className="mt-4 font-bold">{b.title}</h2>
            <p className="mt-1.5 text-sm text-muted-foreground">{b.text}</p>
          </div>
        ))}
      </section>

      <section className="grid gap-4 rounded-3xl border bg-white p-6 shadow-sm sm:p-8">
        <h2 className="text-xl font-bold">{t.stepsTitle}</h2>
        <ol className="grid gap-3">
          {t.steps.map((s, i) => (
            <li key={s} className="flex items-center gap-3">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground">{i + 1}</span>
              {s}
            </li>
          ))}
        </ol>
        <p className="rounded-2xl bg-muted p-4 text-sm text-muted-foreground">{t.commissionNote}</p>
      </section>
    </div>
  );
}
