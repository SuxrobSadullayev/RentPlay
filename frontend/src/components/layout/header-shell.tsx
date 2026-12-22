"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Header konteyneri. Bosh sahifaning eng tepasida shaffof (hero rasmi ustida oq matn),
 * pastga aylantirilganda yoki boshqa sahifalarda oq fon + chegara.
 * Ichidagi elementlar `group-data-[overlay=true]/header:` orqali rangini moslaydi.
 */
export function HeaderShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const isHome = /^\/(uz|ru)\/?$/.test(pathname);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const overlay = isHome && !scrolled;

  return (
    <header
      data-overlay={overlay}
      className={cn(
        "group/header sticky top-0 z-40 transition-colors duration-300",
        overlay
          ? "border-b border-transparent bg-transparent text-white"
          : "border-b border-border bg-white/85 text-foreground backdrop-blur-md",
      )}
    >
      {children}
    </header>
  );
}
