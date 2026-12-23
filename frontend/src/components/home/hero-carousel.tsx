"use client";

import { ArrowRightIcon, Gamepad2Icon, PauseIcon, PlayIcon } from "lucide-react";
import Image, { type StaticImageData } from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { buttonVariants } from "@/components/ui/button";
import { nextIndex } from "@/lib/promo";
import { cn } from "@/lib/utils";

/** Slayd ko'rinishi — matnlar serverda tayyorlanadi (lug'at va narx formati), bu yerga tayyor satrlar keladi. */
export type HeroSlide = {
  id: string;
  /** Fon: surat (litsenziyasi tekshirilgan) yoki rasmsiz — brend rangidagi gradient. */
  image: StaticImageData | null;
  tone: "blue" | "violet" | "teal";
  title: string;
  text: string;
  price: string | null;
  count: string | null;
  cta: { label: string; href: string };
};

export type HeroCarouselLabels = { region: string; slide: string; goTo: string; pause: string; play: string };

/** Har slayd shuncha turadi. WCAG 2.2.2: 5 soniyadan uzoq harakatlanadigan kontentni to'xtatish imkoni bo'lishi shart. */
const INTERVAL_MS = 6000;
const SWIPE_PX = 40;

const TONES: Record<HeroSlide["tone"], string> = {
  blue: "bg-gradient-to-br from-[#0b1d5c] via-[#163fc7] to-[#1f5cff]",
  violet: "bg-gradient-to-br from-[#120a2e] via-[#3b1d8f] to-[#6d3cff]",
  teal: "bg-gradient-to-br from-[#04212e] via-[#0b5d78] to-[#13a3b8]",
};

function subscribeReducedMotion(onChange: () => void) {
  const query = window.matchMedia("(prefers-reduced-motion: reduce)");
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/** "Harakatni kamaytirish" yoqilgan bo'lsa (OS sozlamasi) slaydlar o'zi aylanmaydi. */
function useReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeReducedMotion,
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    () => false,
  );
}

/**
 * Hero: fonda aylanuvchi PlayStation reklamasi, ustida sarlavha va qidiruv (`children`, serverda render bo'ladi),
 * pastda joriy taklif kartasi. Qidiruv hero'ning asosiy vazifasi bo'lib qoladi — reklama uni to'smaydi.
 * Sichqoncha yoki fokus karta ustida bo'lsa, "Pauza" bosilsa yoki harakat kamaytirilgan bo'lsa — aylanmaydi.
 */
export function HeroCarousel({ slides, labels, children }: { slides: HeroSlide[]; labels: HeroCarouselLabels; children: ReactNode }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [holding, setHolding] = useState(false); // sichqoncha yoki klaviatura fokusi karta ustida
  const [interacted, setInteracted] = useState(false);
  const reducedMotion = useReducedMotion();
  const swipeFrom = useRef<number | null>(null);
  const total = slides.length;
  const autoplay = total > 1 && !paused && !holding && !reducedMotion;

  useEffect(() => {
    if (!autoplay) return;
    const timer = setTimeout(() => setIndex((i) => nextIndex(i, total, 1)), INTERVAL_MS);
    return () => clearTimeout(timer);
  }, [autoplay, index, total]);

  const go = (target: number) => {
    setInteracted(true);
    setIndex(nextIndex(target, total, 0));
  };

  if (total === 0) return null;

  return (
    <>
      <div aria-hidden className="absolute inset-0">
        {slides.map((slide, i) => (
          <div
            key={slide.id}
            className={cn("absolute inset-0 transition-opacity duration-1000 ease-out", i === index ? "opacity-100" : "opacity-0")}
          >
            {slide.image ? (
              <Image
                src={slide.image}
                alt=""
                fill
                // Faqat birinchi slayd rasmi — sahifaning eng katta elementi (LCP); qolganlari keyin yuklanadi.
                preload={i === 0}
                placeholder="blur"
                sizes="100vw"
                className="object-cover object-[50%_45%]"
              />
            ) : (
              <div className={cn("absolute inset-0", TONES[slide.tone])}>
                <Gamepad2Icon className="absolute top-1/2 -right-16 size-[34rem] -translate-y-1/3 rotate-[-18deg] text-white/[0.07]" />
                <div className="absolute inset-0 bg-[radial-gradient(ellipse_60%_50%_at_75%_30%,rgba(255,255,255,0.18),transparent)]" />
              </div>
            )}
          </div>
        ))}
        {/* Matn har qanday fonda o'qilishi uchun to'q qatlamlar; pastda oq fonga silliq o'tadi. */}
        <div className="absolute inset-0 bg-gradient-to-b from-[#050d2b]/80 via-[#0a1f6e]/50 to-[#0d2a8a]/25" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_50%_40%_at_50%_35%,rgba(5,13,43,0.45),transparent)]" />
        <div className="absolute inset-x-0 bottom-0 h-28 bg-gradient-to-b from-transparent to-background" />
      </div>

      <div className="relative mx-auto flex max-w-5xl flex-col items-center gap-5 px-4 pt-16 pb-28 text-center text-white sm:min-h-[40rem] sm:pt-24 sm:pb-32">
        {children}

        <div
          role="region"
          aria-roledescription="carousel"
          aria-label={labels.region}
          className="mt-6 w-full max-w-3xl"
          onMouseEnter={() => setHolding(true)}
          onMouseLeave={() => setHolding(false)}
          onFocus={() => setHolding(true)}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget)) setHolding(false);
          }}
          onPointerDown={(e) => {
            swipeFrom.current = e.clientX;
          }}
          onPointerUp={(e) => {
            if (swipeFrom.current === null) return;
            const dx = e.clientX - swipeFrom.current;
            swipeFrom.current = null;
            if (Math.abs(dx) >= SWIPE_PX) go(index + (dx < 0 ? 1 : -1));
          }}
        >
          {/*
            Hamma slaydlar bitta katakda ustma-ust turadi: konteyner balandligi eng baland slaydga teng, shuning uchun
            almashganda sahifa sakramaydi (layout shift). Ko'rinmaydiganlari `inert` — Tab ularning havolasiga tushmaydi.
            Avtomatik aylanishda ekran o'quvchi har 6 soniyada gapirmasin; foydalanuvchi o'zi almashtirsa — o'qib beradi.
          */}
          <div aria-live={interacted && !autoplay ? "polite" : "off"} className="grid">
            {slides.map((slide, i) => (
              <div
                key={slide.id}
                role="group"
                aria-roledescription="slide"
                aria-label={labels.slide.replace("{index}", String(i + 1)).replace("{total}", String(total))}
                aria-hidden={i !== index}
                inert={i !== index}
                className={cn(
                  "flex flex-col items-start gap-4 rounded-3xl bg-white/12 px-5 py-4 text-left ring-1 ring-white/25 backdrop-blur-md transition duration-500 [grid-area:1/1] sm:flex-row sm:items-center",
                  i === index ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-1 opacity-0",
                )}
              >
                <div className="min-w-0 flex-1">
                  <p className="text-lg font-bold sm:text-xl">{slide.title}</p>
                  <p className="mt-0.5 text-sm text-white/80">{slide.text}</p>
                  {(slide.price || slide.count) && (
                    <p className="mt-2 flex flex-wrap gap-2 text-xs font-semibold">
                      {slide.price && <span className="rounded-full bg-white px-2.5 py-1 text-primary">{slide.price}</span>}
                      {slide.count && <span className="rounded-full bg-white/15 px-2.5 py-1">{slide.count}</span>}
                    </p>
                  )}
                </div>
                <Link
                  href={slide.cta.href}
                  className={cn(buttonVariants({ size: "lg" }), "shrink-0 bg-white text-primary shadow-none hover:bg-white/90")}
                >
                  {slide.cta.label}
                  <ArrowRightIcon />
                </Link>
              </div>
            ))}
          </div>

          {total > 1 && (
            <div className="mt-3 flex items-center justify-center gap-1">
              {slides.map((slide, i) => (
                <button
                  key={slide.id}
                  type="button"
                  aria-label={labels.goTo.replace("{index}", String(i + 1))}
                  aria-current={i === index ? "true" : undefined}
                  onClick={() => go(i)}
                  className="group flex h-6 min-w-6 items-center justify-center px-1"
                >
                  <span className={cn("block h-1.5 rounded-full transition-all", i === index ? "w-6 bg-white" : "w-1.5 bg-white/45 group-hover:bg-white/70")} />
                </button>
              ))}
              <button
                type="button"
                aria-label={paused ? labels.play : labels.pause}
                onClick={() => {
                  setInteracted(true);
                  setPaused((p) => !p);
                }}
                className="ml-1 flex size-6 items-center justify-center rounded-full text-white/80 hover:bg-white/15 hover:text-white"
              >
                {paused ? <PlayIcon className="size-3.5" /> : <PauseIcon className="size-3.5" />}
              </button>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
