"use client";

import { BellIcon, CalendarCheckIcon, LayoutGridIcon, LogOutIcon, MessageCircleIcon, ShieldIcon, UserIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useLogout } from "@/components/auth/logout-button";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useI18n } from "@/i18n/dictionary-provider";
import { localePath } from "@/i18n/paths";
import { formatUzPhone } from "@/lib/phone";

export type HeaderUser = { id: string; firstName: string; lastName: string; phone: string; isHost: boolean; isStaff: boolean };

/** Header'dagi profil menyusi (TZ 4.1). */
export function UserMenu({ user }: { user: HeaderUser }) {
  const { locale, dict } = useI18n();
  const router = useRouter();
  const { logout, pending } = useLogout();
  const initials = `${user.firstName[0] ?? ""}${user.lastName[0] ?? ""}`.toUpperCase();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={
          <Button
            variant="secondary"
            className="gap-2 pl-1.5 overlay:bg-white/15 overlay:text-white"
          />
        }>
        {/* Nom matndan olinadi ("Mening hisobim: Ism"), aria-label emas: ko'rinadigan ism nom ichida qolsin (WCAG 2.5.3 —
            ovozli boshqaruvda ismni aytib bosish mumkin). Bosh harflar faqat bezak. */}
        <span className="sr-only">{dict.auth.account}: </span>
        <span aria-hidden className="flex size-6 items-center justify-center rounded-full bg-primary text-[0.65rem] font-semibold text-primary-foreground">
          {initials}
        </span>
        <span className="max-w-32 truncate">{user.firstName}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        {/* Base UI'da Label faqat Group ichida ishlaydi (aks holda "error #31" bilan qulaydi). */}
        <DropdownMenuGroup>
          <DropdownMenuLabel>
          <span className="block truncate font-medium text-foreground">
            {user.firstName} {user.lastName}
          </span>
          <span className="block text-xs font-normal text-muted-foreground">{formatUzPhone(user.phone)}</span>
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => router.push(localePath(locale, "/bookings"))}>
          <CalendarCheckIcon />
          {dict.nav.myBookings}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => router.push(localePath(locale, "/messages"))}>
          <MessageCircleIcon />
          {dict.nav.messages}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => router.push(localePath(locale, "/notifications"))}>
          <BellIcon />
          {dict.nav.notifications}
        </DropdownMenuItem>
        {user.isHost && (
          <DropdownMenuItem onClick={() => router.push(localePath(locale, "/host"))}>
            <LayoutGridIcon />
            {dict.nav.myListings}
          </DropdownMenuItem>
        )}
        {user.isStaff && (
          <DropdownMenuItem onClick={() => router.push(localePath(locale, "/admin"))}>
            <ShieldIcon />
            {dict.admin.title}
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onClick={() => router.push(localePath(locale, "/account"))}>
          <UserIcon />
          {dict.auth.account}
        </DropdownMenuItem>
        <DropdownMenuItem disabled={pending} onClick={() => void logout()}>
          <LogOutIcon />
          {dict.auth.logout}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
