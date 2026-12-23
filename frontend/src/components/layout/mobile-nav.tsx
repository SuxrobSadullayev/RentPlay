"use client";

import { MenuIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { useI18n } from "@/i18n/dictionary-provider";
import { localePath } from "@/i18n/paths";
import { cn } from "@/lib/utils";
import { mainNavLinks } from "./nav-links";
import type { HeaderUser } from "./user-menu";
import { LogoutButton } from "@/components/auth/logout-button";

/** Mobil versiyadagi hamburger menyu (TZ 4.1). Havola bosilganda menyu yopiladi. */
export function MobileNav({ user }: { user: HeaderUser | null }) {
  const { locale, dict } = useI18n();
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            aria-label={dict.nav.menu}
            className="overlay:text-white overlay:hover:bg-white/15"
          />
        }
      >
        <MenuIcon />
      </SheetTrigger>
      <SheetContent side="right" className="w-72">
        <SheetHeader>
          <SheetTitle>{dict.nav.menu}</SheetTitle>
        </SheetHeader>
        <nav aria-label={dict.nav.mainNavigation} className="flex flex-col gap-1 px-4">
          {mainNavLinks(dict).map((link) => (
            <Link
              key={link.href}
              href={localePath(locale, link.href)}
              onClick={close}
              className="rounded-xl px-3 py-2.5 text-sm font-medium hover:bg-accent hover:text-accent-foreground"
            >
              {link.label}
            </Link>
          ))}
        </nav>
        <div className="mt-auto flex flex-col gap-2 p-4">
          {user ? (
            <>
              <Link
                href={localePath(locale, "/bookings")}
                onClick={close}
                className={cn(buttonVariants({ variant: "secondary", size: "lg" }))}
              >
                {dict.nav.myBookings}
              </Link>
              <Link
                href={localePath(locale, "/messages")}
                onClick={close}
                className={cn(buttonVariants({ variant: "secondary", size: "lg" }))}
              >
                {dict.nav.messages}
              </Link>
              {user.isHost && (
                <Link
                  href={localePath(locale, "/host")}
                  onClick={close}
                  className={cn(buttonVariants({ variant: "secondary", size: "lg" }))}
                >
                  {dict.nav.myListings}
                </Link>
              )}
              {user.isStaff && (
                <Link
                  href={localePath(locale, "/admin")}
                  onClick={close}
                  className={cn(buttonVariants({ variant: "secondary", size: "lg" }))}
                >
                  {dict.admin.title}
                </Link>
              )}
              <Link
                href={localePath(locale, "/account")}
                onClick={close}
                className={cn(buttonVariants({ variant: "outline", size: "lg" }))}
              >
                {dict.auth.account} · {user.firstName}
              </Link>
              <LogoutButton size="lg" variant="ghost" />
            </>
          ) : (
            <>
              <Link
                href={localePath(locale, "/login")}
                onClick={close}
                className={cn(buttonVariants({ variant: "outline", size: "lg" }))}
              >
                {dict.nav.login}
              </Link>
              <Link
                href={localePath(locale, "/register")}
                onClick={close}
                className={cn(buttonVariants({ size: "lg" }))}
              >
                {dict.nav.register}
              </Link>
            </>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
