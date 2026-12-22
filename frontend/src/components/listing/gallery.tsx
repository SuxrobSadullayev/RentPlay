"use client";

import { ChevronLeftIcon, ChevronRightIcon, ExpandIcon, ImageOffIcon, XIcon } from "lucide-react";
import Image from "next/image";
import { useCallback, useState } from "react";
import { Dialog, DialogClose, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useI18n } from "@/i18n/dictionary-provider";
import { formatMessage } from "@/i18n/format-message";
import { cn } from "@/lib/utils";

type Photo = { id: string; url: string; width: number; height: number };

/**
 * Galereya (TZ 6.1): katta asosiy rasm + kichik rasmlar, bosilganda to'liq ekran.
 * To'liq ekranda ← → tugmalari va klaviatura strelkalari ishlaydi.
 * Backend rasmlarni allaqachon WebP va ≤2000px qilib saqlaydi, shuning uchun `unoptimized`.
 */
export function Gallery({ photos, title }: { photos: Photo[]; title: string }) {
  const { dict } = useI18n();
  const t = dict.listingPage;
  const [index, setIndex] = useState(0);
  const [open, setOpen] = useState(false);
  const count = photos.length;
  const step = useCallback((delta: number) => setIndex((i) => (i + delta + count) % count), [count]);

  if (count === 0) {
    return (
      <div className="flex aspect-[16/10] flex-col items-center justify-center gap-2 rounded-3xl border bg-muted text-sm text-muted-foreground">
        <ImageOffIcon className="size-8" aria-hidden />
        {dict.listing.noPhoto}
      </div>
    );
  }

  const current = photos[index];
  const alt = (i: number) => `${title} — ${formatMessage(t.photoOf, { index: i + 1, total: count })}`;

  return (
    <div className="grid gap-3">
      <div className="group relative aspect-[16/10] overflow-hidden rounded-3xl border bg-muted">
        <button type="button" className="absolute inset-0 cursor-zoom-in" onClick={() => setOpen(true)} aria-label={t.openGallery}>
          <Image src={current.url} alt={alt(index)} fill unoptimized preload={index === 0} sizes="(min-width: 1024px) 60vw, 100vw" className="object-cover" />
        </button>
        <span className="pointer-events-none absolute right-3 bottom-3 inline-flex items-center gap-1.5 rounded-full bg-black/60 px-3 py-1 text-xs text-white">
          <ExpandIcon className="size-3.5" aria-hidden />
          {formatMessage(t.photoOf, { index: index + 1, total: count })}
        </span>
        {count > 1 && (
          <>
            <NavButton side="left" label={t.prevPhoto} onClick={() => step(-1)} />
            <NavButton side="right" label={t.nextPhoto} onClick={() => step(1)} />
          </>
        )}
      </div>

      {count > 1 && (
        <ul className="flex gap-2 overflow-x-auto pb-1" aria-label={t.photos}>
          {photos.map((p, i) => (
            <li key={p.id} className="shrink-0">
              <button
                type="button"
                onClick={() => setIndex(i)}
                aria-label={alt(i)}
                aria-current={i === index}
                className={cn(
                  "relative block h-16 w-24 overflow-hidden rounded-xl border-2 transition",
                  i === index ? "border-primary" : "border-transparent opacity-70 hover:opacity-100",
                )}
              >
                <Image src={p.url} alt="" fill unoptimized sizes="96px" className="object-cover" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          showCloseButton={false}
          className="h-[100dvh] max-h-none w-screen max-w-none rounded-none bg-black/95 p-0 ring-0 sm:max-w-none"
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft") step(-1);
            if (e.key === "ArrowRight") step(1);
          }}
        >
          <DialogTitle className="sr-only">{alt(index)}</DialogTitle>
          <div className="relative h-full w-full">
            <Image src={current.url} alt={alt(index)} fill unoptimized sizes="100vw" className="object-contain" />
          </div>
          <span className="absolute top-4 left-4 rounded-full bg-white/10 px-3 py-1 text-xs text-white">
            {formatMessage(t.photoOf, { index: index + 1, total: count })}
          </span>
          <DialogClose
            aria-label={t.close}
            className="absolute top-3 right-3 flex size-10 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
          >
            <XIcon className="size-5" />
          </DialogClose>
          {count > 1 && (
            <>
              <NavButton side="left" label={t.prevPhoto} onClick={() => step(-1)} dark />
              <NavButton side="right" label={t.nextPhoto} onClick={() => step(1)} dark />
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function NavButton({ side, label, onClick, dark }: { side: "left" | "right"; label: string; onClick: () => void; dark?: boolean }) {
  const Icon = side === "left" ? ChevronLeftIcon : ChevronRightIcon;
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className={cn(
        "absolute top-1/2 flex size-10 -translate-y-1/2 items-center justify-center rounded-full shadow-md transition",
        side === "left" ? "left-3" : "right-3",
        dark ? "bg-white/10 text-white hover:bg-white/20" : "bg-white/90 text-foreground opacity-0 group-hover:opacity-100 focus-visible:opacity-100 hover:bg-white",
      )}
    >
      <Icon className="size-5" />
    </button>
  );
}
