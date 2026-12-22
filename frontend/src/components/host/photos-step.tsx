"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ChevronLeftIcon, ChevronRightIcon, ImagePlusIcon, StarIcon, Trash2Icon } from "lucide-react";
import Image from "next/image";
import { useRef, useState, type ChangeEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n/dictionary-provider";
import { formatMessage } from "@/i18n/format-message";
import { useErrorMessage } from "@/i18n/use-error-message";
import { backendUrl, request } from "@/lib/api/browser";
import { IMAGE_TYPES, LIMITS, imageProblem, moveItem, type OwnListing } from "@/lib/host-listings";
import { hostKeys } from "./queries";

/**
 * 5-qadam: rasmlar (TZ 8.2). Har bir fayl alohida so'rov bilan yuklanadi — biri xato bo'lsa, qolganlari ketadi
 * va progress aniq ko'rinadi. Backend rasmni qayta kodlaydi (WebP, EXIF/GPS o'chiriladi), shuning uchun brauzerdagi
 * tekshiruv faqat qulaylik uchun: noto'g'ri faylni serverga yubormasdan oldin aytib qo'yamiz.
 */
export function PhotosStep({ listing }: { listing: OwnListing }) {
  const { dict } = useI18n();
  const t = dict.hostListing.photos;
  const errorMessage = useErrorMessage();
  const queryClient = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const images = listing.images;
  const save = (updated: OwnListing) => {
    queryClient.setQueryData(hostKeys.listing(listing.id), updated);
    void queryClient.invalidateQueries({ queryKey: hostKeys.listings });
  };

  const upload = async (files: File[]) => {
    const room = LIMITS.images - images.length;
    if (files.length > room) toast.error(t.tooMany);
    const accepted = files.slice(0, Math.max(room, 0)).filter((f) => {
      const problem = imageProblem(f);
      if (problem) toast.error(formatMessage(problem === "type" ? t.badType : t.tooBig, { name: f.name }));
      return problem === null;
    });
    if (accepted.length === 0) return;
    setProgress({ done: 0, total: accepted.length });
    for (const [i, file] of accepted.entries()) {
      const body = new FormData();
      body.append("file", file);
      try {
        save(await request<OwnListing>(backendUrl(`/listings/${listing.id}/images`), { method: "POST", formData: body }));
      } catch (error) {
        toast.error(`${file.name}: ${errorMessage(error)}`);
      }
      setProgress({ done: i + 1, total: accepted.length });
    }
    setProgress(null);
  };

  const onPick = (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = ""; // o'sha faylni yana tanlash mumkin bo'lsin
    void upload(files);
  };

  const remove = useMutation({
    mutationFn: (imageId: string) =>
      request<OwnListing>(backendUrl(`/listings/${listing.id}/images/${imageId}`), { method: "DELETE" }),
    onSuccess: save,
    onError: (error) => toast.error(errorMessage(error)),
  });

  const reorder = useMutation({
    mutationFn: (ids: string[]) =>
      request<OwnListing>(backendUrl(`/listings/${listing.id}/images/order`), { method: "PUT", json: { image_ids: ids } }),
    onSuccess: save,
    onError: (error) => toast.error(errorMessage(error)),
  });

  const move = (from: number, to: number) => reorder.mutate(moveItem(images.map((i) => i.id), from, to));
  const busy = progress !== null || remove.isPending || reorder.isPending;
  const showActiveNote = listing.status === "ACTIVE" || listing.status === "PAUSED";

  return (
    <div className="grid gap-5">
      <p className="text-sm text-muted-foreground">{t.hint}</p>
      {showActiveNote && <p className="rounded-2xl bg-amber-50 p-3 text-sm text-amber-800">{t.activeNote}</p>}

      {images.length === 0 ? (
        <p className="rounded-2xl border border-dashed bg-muted/40 p-8 text-center text-sm text-muted-foreground">{t.empty}</p>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {images.map((img, i) => (
            <li key={img.id} className="group relative overflow-hidden rounded-2xl border bg-muted">
              <div className="relative aspect-[4/3]">
                <Image src={img.url} alt="" fill unoptimized sizes="(min-width: 640px) 33vw, 50vw" className="object-cover" />
              </div>
              {i === 0 && (
                <span className="absolute top-2 left-2 rounded-full bg-primary px-2.5 py-1 text-xs font-semibold text-primary-foreground">
                  {t.main}
                </span>
              )}
              <div className="flex items-center justify-between gap-1 bg-white p-1.5">
                <div className="flex gap-1">
                  <Button type="button" variant="ghost" size="icon-sm" disabled={busy || i === 0} onClick={() => move(i, i - 1)} aria-label={t.moveLeft}>
                    <ChevronLeftIcon />
                  </Button>
                  <Button type="button" variant="ghost" size="icon-sm" disabled={busy || i === images.length - 1} onClick={() => move(i, i + 1)} aria-label={t.moveRight}>
                    <ChevronRightIcon />
                  </Button>
                  {i > 0 && (
                    <Button type="button" variant="ghost" size="icon-sm" disabled={busy} onClick={() => move(i, 0)} aria-label={t.makeMain} title={t.makeMain}>
                      <StarIcon />
                    </Button>
                  )}
                </div>
                <Button type="button" variant="ghost" size="icon-sm" disabled={busy} onClick={() => remove.mutate(img.id)} aria-label={t.delete} className="text-destructive">
                  <Trash2Icon />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <input ref={inputRef} type="file" accept={IMAGE_TYPES.join(",")} multiple hidden onChange={onPick} />
        <Button type="button" variant="outline" disabled={busy || images.length >= LIMITS.images} onClick={() => inputRef.current?.click()}>
          <ImagePlusIcon />
          {t.upload}
        </Button>
        <span className="text-sm text-muted-foreground" aria-live="polite">
          {progress ? formatMessage(t.uploading, progress) : `${images.length} / ${LIMITS.images}`}
        </span>
      </div>
    </div>
  );
}
