"use client";

import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Field, fieldAria } from "@/components/auth/field";
import { CheckRow, textareaClass } from "@/components/host/form-steps";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useI18n } from "@/i18n/dictionary-provider";
import { formatMessage } from "@/i18n/format-message";
import { useErrorMessage } from "@/i18n/use-error-message";
import { backendUrl, request } from "@/lib/api/browser";
import type { Booking } from "@/lib/bookings";
import { formatUZS } from "@/lib/format";
import { HANDOVER_LIMITS, kitFormData, validateKitForm, type Kit, type KitErrors, type KitForm } from "@/lib/handover";
import { LIMITS } from "@/lib/host-listings";
import { PhotoPicker } from "./photo-picker";

type Kind = "HANDOVER" | "RETURN";

/**
 * Dalolatnoma formasi (TZ 11.3, 11.4): rasmlar + komplekt + tashqi holat.
 * Topshirishda host to'ldiradi (komplekt e'londan olinadi), qaytarishda renter (komplekt topshirishdagidan).
 * Oldindan to'ldirilgan qiymatlar faqat qulaylik: odam haqiqatda ko'rganini belgilaydi.
 */
export function HandoverDialog({
  kind,
  booking,
  initialKit,
  open,
  onOpenChange,
  onDone,
}: {
  kind: Kind;
  booking: Booking;
  initialKit: Kit | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone: (booking: Booking) => void;
}) {
  const { dict } = useI18n();
  const t = dict.handover;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{kind === "HANDOVER" ? t.handOverTitle : t.returnTitle}</DialogTitle>
          <DialogDescription>{kind === "HANDOVER" ? t.handOverIntro : t.returnIntro}</DialogDescription>
        </DialogHeader>
        {/* Forma faqat ochilganda yaratiladi: har safar toza holat va yangi `initialKit`. */}
        {open && <HandoverFormBody kind={kind} booking={booking} initialKit={initialKit} onCancel={() => onOpenChange(false)} onDone={onDone} />}
      </DialogContent>
    </Dialog>
  );
}

function HandoverFormBody({
  kind,
  booking,
  initialKit,
  onCancel,
  onDone,
}: {
  kind: Kind;
  booking: Booking;
  initialKit: Kit | null;
  onCancel: () => void;
  onDone: (booking: Booking) => void;
}) {
  const { locale, dict } = useI18n();
  const t = dict.handover;
  const errorMessage = useErrorMessage();
  const [form, setForm] = useState<KitForm>({
    controllers_count: initialKit?.controllers_count ?? 1,
    has_hdmi_cable: initialKit?.has_hdmi_cable ?? true,
    has_power_cable: initialKit?.has_power_cable ?? true,
    has_charging_cable: initialKit?.has_charging_cable ?? true,
    condition_note: "",
    photos: [],
  });
  const [controllers, setControllers] = useState(String(form.controllers_count));
  const [errors, setErrors] = useState<KitErrors>({});
  const askDeposit = kind === "HANDOVER" && booking.deposit_status === "REQUIRED" && booking.deposit_amount > 0;
  const [depositReceived, setDepositReceived] = useState(false);

  const submit = useMutation({
    mutationFn: (data: FormData) =>
      request<Booking>(backendUrl(`/bookings/${booking.id}/${kind === "HANDOVER" ? "handover" : "return"}`), { method: "POST", formData: data }),
    onSuccess: onDone,
    onError: (error) => toast.error(errorMessage(error)),
  });

  const clearError = (key: keyof KitErrors) =>
    setErrors((current) => {
      const next = { ...current };
      delete next[key];
      return next;
    });
  const set = <K extends keyof KitForm>(key: K, value: KitForm[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    // Tuzatilgan maydonning eski xatosi qolib ketmasin.
    if (key in errors) clearError(key as keyof KitErrors);
  };
  const err = (key: keyof KitErrors) => (errors[key] ? t.errors[errors[key]] : undefined);

  return (
    <form
      noValidate
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const trimmed = controllers.trim();
        const next = { ...form, controllers_count: /^\d+$/.test(trimmed) ? Number(trimmed) : -1 };
        const found = validateKitForm(next);
        setErrors(found);
        if (Object.keys(found).length > 0) return;
        submit.mutate(kitFormData(next, askDeposit ? { deposit_received: depositReceived } : {}));
      }}
    >
      <PhotoPicker
        onChange={(photos) => set("photos", photos)}
        max={HANDOVER_LIMITS.maxPhotos}
        label={t.fields.photos}
        addLabel={t.fields.addPhotos}
        removeLabel={t.fields.remove}
        hint={formatMessage(t.fields.photosHint, { min: HANDOVER_LIMITS.minPhotos, max: HANDOVER_LIMITS.maxPhotos, mb: LIMITS.imageMb })}
        error={err("photos")}
      />

      <Field id="ho-controllers" label={t.fields.controllers} error={err("controllers_count")}>
        <Input
          {...fieldAria("ho-controllers", err("controllers_count"))}
          inputMode="numeric"
          value={controllers}
          onChange={(e) => {
            setControllers(e.target.value);
            clearError("controllers_count");
          }}
          className="h-11 max-w-32"
        />
      </Field>

      <div className="grid gap-2 sm:grid-cols-3">
        <CheckRow id="ho-hdmi" checked={form.has_hdmi_cable} onChange={(v) => set("has_hdmi_cable", v)}>{t.fields.hdmi}</CheckRow>
        <CheckRow id="ho-power" checked={form.has_power_cable} onChange={(v) => set("has_power_cable", v)}>{t.fields.power}</CheckRow>
        <CheckRow id="ho-charging" checked={form.has_charging_cable} onChange={(v) => set("has_charging_cable", v)}>{t.fields.charging}</CheckRow>
      </div>

      <Field id="ho-note" label={t.fields.note} error={err("condition_note")}>
        <textarea
          {...fieldAria("ho-note", err("condition_note"))}
          rows={3}
          maxLength={HANDOVER_LIMITS.noteMax}
          value={form.condition_note}
          onChange={(e) => set("condition_note", e.target.value)}
          placeholder={t.fields.notePlaceholder}
          className={textareaClass}
        />
      </Field>

      {askDeposit && (
        <CheckRow id="ho-deposit" checked={depositReceived} onChange={setDepositReceived}>
          {formatMessage(t.fields.depositReceived, { amount: formatUZS(booking.deposit_amount, locale) })}
        </CheckRow>
      )}

      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onCancel}>{dict.bookings.back}</Button>
        <Button type="submit" disabled={submit.isPending}>{submit.isPending ? t.submitting : t.submit}</Button>
      </DialogFooter>
    </form>
  );
}
