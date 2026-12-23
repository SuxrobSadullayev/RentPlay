"use client";

import { useMutation } from "@tanstack/react-query";
import { ImagePlusIcon, SendHorizontalIcon, XIcon } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n/dictionary-provider";
import { useErrorMessage } from "@/i18n/use-error-message";
import { backendUrl, request } from "@/lib/api/browser";
import { composerProblem, type Message } from "@/lib/chat";
import { imageProblem } from "@/lib/host-listings";

/**
 * Xabar yozish maydoni. Enter — yuborish, Shift+Enter — yangi qator.
 * Rasm tanlansa, matn uning izohi bo'ladi (backend: `POST /conversations/{id}/images`, izoh ≤500).
 */
export function Composer({ conversationId, onSent }: { conversationId: string; onSent: (m: Message) => void }) {
  const { dict } = useI18n();
  const errorMessage = useErrorMessage();
  const [text, setText] = useState("");
  const [image, setImage] = useState<{ file: File; url: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // Oldindan ko'rish havolasi (`blob:`) almashtirilganda yoki komponent yopilganda bo'shatiladi.
  const liveUrl = useRef<string | null>(null);
  useEffect(() => () => {
    if (liveUrl.current) URL.revokeObjectURL(liveUrl.current);
  }, []);
  const replaceImage = (file: File | null) => {
    if (liveUrl.current) URL.revokeObjectURL(liveUrl.current);
    const next = file ? { file, url: URL.createObjectURL(file) } : null;
    liveUrl.current = next?.url ?? null;
    setImage(next);
  };

  const send = useMutation({
    mutationFn: ({ body, file }: { body: string; file: File | null }) => {
      if (file) {
        const form = new FormData();
        form.append("image", file);
        if (body) form.append("caption", body);
        return request<Message>(backendUrl(`/conversations/${conversationId}/images`), { method: "POST", formData: form });
      }
      return request<Message>(backendUrl(`/conversations/${conversationId}/messages`), { method: "POST", json: { body } });
    },
    onSuccess: (message) => {
      setText("");
      replaceImage(null);
      onSent(message);
      textRef.current?.focus();
    },
    onError: (e) => setError(errorMessage(e)),
  });

  const submit = () => {
    if (send.isPending) return;
    const problem = composerProblem(text, image !== null);
    if (problem === "empty") return;
    if (problem) {
      setError(problem === "tooLong" ? dict.chat.tooLong : dict.chat.captionTooLong);
      return;
    }
    setError(null);
    send.mutate({ body: text.trim(), file: image?.file ?? null });
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    // isComposing — kirill/lotin almashtirgichlar (IME) so'zni tugatayotganda Enter yuborib yubormasin.
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
    }
  };

  return (
    <div className="border-t bg-white p-3">
      {image && (
        <div className="mb-2 flex items-center gap-2">
          {/* eslint-disable-next-line @next/next/no-img-element -- blob: havola, next/image kerak emas */}
          <img src={image.url} alt="" className="size-16 rounded-xl border object-cover" />
          <Button variant="ghost" size="icon-sm" aria-label={dict.chat.removeImage} onClick={() => replaceImage(null)}>
            <XIcon />
          </Button>
        </div>
      )}
      {error && <p role="alert" className="mb-2 text-sm text-destructive">{error}</p>}
      <div className="flex items-end gap-2">
        {/* Ko'rinmas va tab tartibida emas: rasmni "Rasm biriktirish" tugmasi tanlaydi. */}
        <input
          ref={fileRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0] ?? null;
            e.target.value = ""; // o'sha faylni qayta tanlash ham ishlasin
            if (!file) return;
            const problem = imageProblem(file);
            if (problem) {
              setError(problem === "type" ? dict.chat.imageType : dict.chat.imageSize);
              return;
            }
            setError(null);
            replaceImage(file);
          }}
        />
        <Button
          variant="ghost"
          size="icon-lg"
          className="rounded-full"
          aria-label={dict.chat.attach}
          disabled={send.isPending}
          onClick={() => fileRef.current?.click()}
        >
          <ImagePlusIcon />
        </Button>
        <textarea
          ref={textRef}
          value={text}
          rows={1}
          onChange={(e) => {
            setText(e.target.value);
            if (error) setError(null);
          }}
          onKeyDown={onKeyDown}
          placeholder={image ? dict.chat.captionPlaceholder : dict.chat.placeholder}
          aria-label={image ? dict.chat.captionPlaceholder : dict.chat.placeholder}
          className="field-sizing-content max-h-36 min-h-9 flex-1 resize-none rounded-2xl border bg-muted/40 px-4 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
        />
        <Button size="icon-lg" className="rounded-full" aria-label={dict.chat.send} disabled={send.isPending} onClick={submit}>
          <SendHorizontalIcon />
        </Button>
      </div>
    </div>
  );
}
