"use client";

import { BanknoteArrowUpIcon, CalendarCheckIcon, CreditCardIcon, FlagIcon, LayoutDashboardIcon, ListChecksIcon, ScaleIcon, StarIcon, UsersIcon, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useI18n } from "@/i18n/dictionary-provider";
import { localePath } from "@/i18n/paths";
import { cn } from "@/lib/utils";

type Item = { href: string; icon: LucideIcon; label: "dashboard" | "users" | "listings" | "reviews" | "reports" | "bookings" | "payments" | "payouts" | "disputes"; exact?: boolean; superAdminOnly?: boolean };

const ITEMS: Item[] = [
  { href: "/admin", icon: LayoutDashboardIcon, label: "dashboard", exact: true },
  { href: "/admin/users", icon: UsersIcon, label: "users" },
  { href: "/admin/listings", icon: ListChecksIcon, label: "listings" },
  { href: "/admin/bookings", icon: CalendarCheckIcon, label: "bookings" },
  { href: "/admin/payments", icon: CreditCardIcon, label: "payments" },
  { href: "/admin/payouts", icon: BanknoteArrowUpIcon, label: "payouts" },
  { href: "/admin/disputes", icon: ScaleIcon, label: "disputes" },
  { href: "/admin/reviews", icon: StarIcon, label: "reviews" },
  { href: "/admin/reports", icon: FlagIcon, label: "reports" },
];

/** Admin menyusi: kompyuterda chap ustun, telefonda gorizontal suriladigan qator. */
export function AdminNav({ superAdmin }: { superAdmin: boolean }) {
  const { locale, dict } = useI18n();
  const pathname = usePathname();
  return (
    <nav aria-label={dict.admin.nav.label} className="lg:sticky lg:top-24 lg:self-start">
      <p className="mb-3 hidden px-3 text-xs font-semibold tracking-wide text-muted-foreground uppercase lg:block">{dict.admin.title}</p>
      <ul className="-mx-4 flex gap-1 overflow-x-auto px-4 pb-1 lg:mx-0 lg:flex-col lg:overflow-visible lg:px-0">
        {ITEMS.filter((item) => superAdmin || !item.superAdminOnly).map(({ href, icon: Icon, label, exact }) => {
          const target = localePath(locale, href);
          const active = exact ? pathname === target : pathname === target || pathname.startsWith(`${target}/`);
          return (
            <li key={href} className="shrink-0">
              <Link
                href={target}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium whitespace-nowrap transition",
                  active ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:bg-accent hover:text-foreground",
                )}
              >
                <Icon className="size-4" aria-hidden />
                {dict.admin.nav[label]}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
