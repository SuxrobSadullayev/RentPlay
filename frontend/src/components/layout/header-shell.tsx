"use client";

import { useEffect, useState, type ReactNode } from "react";

/**
 * Header konteyneri. Sahifada hero bo'lsa (`data-hero` belgisi — hozir bosh sahifa) va pastga
 * aylantirilmagan bo'lsa, header shaffof bo'ladi va hero ustida oq matn bilan turadi; aks holda oq fon.
 *
 * Qaysi sahifa ekanini JavaScript emas, CSS (`body:has([data-hero])`) aniqlaydi: URL'ni o'qish
 * (usePathname) dinamik sahifalarni oldindan render qilishni to'xtatadi va birinchi kadrda "sakrash" beradi.
 * Bu yerda faqat aylantirish holati kuzatiladi. Rang variantlari: `globals.css` → `hero-header:` va `overlay:`.
 */
export function HeaderShell({ children }: { children: ReactNode }) {
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header
      data-scrolled={scrolled}
      className="sticky top-0 z-40 border-b border-border bg-white/85 text-foreground backdrop-blur-md transition-colors duration-300 hero-header:border-transparent hero-header:bg-transparent hero-header:text-white hero-header:backdrop-blur-none"
    >
      {children}
    </header>
  );
}
