"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { Label } from "@/components/ui/label";
import { useI18n } from "@/i18n/dictionary-provider";
import { formatMessage } from "@/i18n/format-message";
import { useErrorMessage } from "@/i18n/use-error-message";
import { authApi, type OtpPurpose, type SendOtpOut } from "./api";
import { DeliveryNote } from "./delivery-note";

const CODE_LENGTH = 6; // backend: otp_length

/**
 * Tasdiqlash kodi bosqichi (register, OTP login, parolni tiklash uchun umumiy). Kod Telegram bot yoki SMS orqali
 * keladi — qayerga ketgani `DeliveryNote`da (qayta yuborilganda kanal o'zgarishi mumkin, masalan bot ulangach).
 * "Qayta yuborish" tugmasi backend aytgan `resend_in` soniya o'tguncha o'chiq turadi —
 * backend baribir rad etadi (OTP_RESEND_TOO_SOON), foydalanuvchini bekorga bostirmaymiz.
 * 6 ta raqam kiritilishi bilan kod avtomatik yuboriladi.
 */
export function OtpStep({
  phone,
  purpose,
  initialDelivery,
  onVerify,
  onBack,
  children,
  submitLabel,
  autoSubmit = true,
}: {
  phone: string;
  purpose: OtpPurpose;
  initialDelivery: SendOtpOut;
  onVerify: (code: string) => Promise<void>;
  onBack: () => void;
  /** Kod bilan birga yuboriladigan qo'shimcha maydonlar (masalan, yangi parol). */
  children?: React.ReactNode;
  submitLabel: string;
  autoSubmit?: boolean;
}) {
  const { dict } = useI18n();
  const errorMessage = useErrorMessage();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [delivery, setDelivery] = useState(initialDelivery);
  const [resendAt, setResendAt] = useState(() => Date.now() + initialDelivery.resend_in * 1000);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const secondsLeft = Math.max(0, Math.ceil((resendAt - now) / 1000));

  async function verify(value: string) {
    if (value.length !== CODE_LENGTH) {
      setError(dict.validation.code);
      return;
    }
    setPending(true);
    setError(null);
    try {
      await onVerify(value);
    } catch (err) {
      setError(errorMessage(err));
      setCode("");
    } finally {
      setPending(false);
    }
  }

  async function resend() {
    setError(null);
    try {
      const result = await authApi.sendOtp(phone, purpose);
      setDelivery(result);
      setResendAt(Date.now() + result.resend_in * 1000);
      setCode("");
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <form
      className="grid gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        void verify(code);
      }}
    >
      <div className="space-y-1">
        <h2 className="text-lg font-semibold">{dict.auth.codeTitle}</h2>
        <DeliveryNote delivery={delivery} phone={phone} />
      </div>

      <div className="grid gap-1.5">
        <Label htmlFor="otp-code">{dict.auth.code}</Label>
        <InputOTP
          id="otp-code"
          maxLength={CODE_LENGTH}
          value={code}
          onChange={(value) => {
            setCode(value);
            if (autoSubmit && value.length === CODE_LENGTH) void verify(value);
          }}
          autoComplete="one-time-code"
          inputMode="numeric"
          pattern="^[0-9]*$"
          disabled={pending}
          autoFocus
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "otp-error" : undefined}
        >
          <InputOTPGroup>
            {Array.from({ length: CODE_LENGTH }, (_, i) => (
              <InputOTPSlot key={i} index={i} className="size-11 text-lg" />
            ))}
          </InputOTPGroup>
        </InputOTP>
        {error && (
          <p id="otp-error" role="alert" className="text-xs text-destructive">
            {error}
          </p>
        )}
      </div>

      {children}

      <Button type="submit" size="lg" className="h-10" disabled={pending}>
        {submitLabel}
      </Button>

      <div className="flex items-center justify-between text-sm">
        <button type="button" onClick={onBack} className="text-muted-foreground hover:text-foreground">
          {dict.auth.changePhone}
        </button>
        <button
          type="button"
          onClick={() => void resend()}
          disabled={secondsLeft > 0}
          className="text-brand-soft hover:underline disabled:text-muted-foreground disabled:no-underline"
        >
          {secondsLeft > 0 ? formatMessage(dict.auth.resendIn, { seconds: secondsLeft }) : dict.auth.resend}
        </button>
      </div>
    </form>
  );
}
