"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import type { z } from "@/lib/zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useI18n } from "@/i18n/dictionary-provider";
import { localePath } from "@/i18n/paths";
import { useErrorMessage } from "@/i18n/use-error-message";
import { authApi, type SendOtpOut } from "./api";
import { Field, fieldAria } from "./field";
import { FormError } from "./form-error";
import { OtpStep } from "./otp-step";
import { PhoneInput } from "./phone-input";
import { authSchemas } from "./schemas";

/** Parolni tiklash (TZ 7.3): telefon → SMS kod + yangi parol. Backend barcha sessiyalarni yopadi. */
export function ForgotForm() {
  const { locale, dict } = useI18n();
  const schemas = useMemo(() => authSchemas(dict), [dict]);
  const errorMessage = useErrorMessage();
  const router = useRouter();
  const [sent, setSent] = useState<{ phone: string; delivery: SendOtpOut } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const phoneForm = useForm<z.input<typeof schemas.phoneOnly>, unknown, z.output<typeof schemas.phoneOnly>>({
    resolver: zodResolver(schemas.phoneOnly),
    defaultValues: { phone: "" },
  });
  // Kod OtpStep ichida; bu forma faqat parol maydonlarini tekshiradi.
  const passwordForm = useForm<z.input<typeof schemas.newPassword>>({
    resolver: zodResolver(schemas.newPassword),
    defaultValues: { new_password: "", confirm: "" },
  });
  const pwErrors = passwordForm.formState.errors;

  if (sent) {
    return (
      <OtpStep
        phone={sent.phone}
        purpose="RESET_PASSWORD"
        initialDelivery={sent.delivery}
        submitLabel={dict.auth.submitReset}
        autoSubmit={false}
        onBack={() => setSent(null)}
        onVerify={async (code) => {
          // Parol maydonlari noto'g'ri bo'lsa, xatolar maydon ostida ko'rinadi va so'rov yuborilmaydi.
          if (!(await passwordForm.trigger())) return;
          const { new_password } = passwordForm.getValues();
          await authApi.resetPassword({ phone: sent.phone, code, new_password });
          toast.success(dict.auth.resetDone);
          router.replace(localePath(locale, "/login"));
        }}
      >
        <Field id="reset-new" label={dict.auth.newPassword} error={pwErrors.new_password?.message}>
          <Input {...fieldAria("reset-new", pwErrors.new_password?.message)} type="password" autoComplete="new-password" {...passwordForm.register("new_password")} />
        </Field>
        <Field id="reset-confirm" label={dict.auth.confirmPassword} error={pwErrors.confirm?.message}>
          <Input {...fieldAria("reset-confirm", pwErrors.confirm?.message)} type="password" autoComplete="new-password" {...passwordForm.register("confirm")} />
        </Field>
      </OtpStep>
    );
  }

  const phoneError = phoneForm.formState.errors.phone?.message;
  return (
    <div className="grid gap-6">
      <form
        noValidate
        className="grid gap-4"
        onSubmit={phoneForm.handleSubmit(async ({ phone }) => {
          setError(null);
          try {
            const result = await authApi.sendOtp(phone, "RESET_PASSWORD");
            setSent({ phone, delivery: result });
          } catch (err) {
            setError(errorMessage(err));
          }
        })}
      >
        <FormError message={error} />
        <Field id="reset-phone" label={dict.auth.phone} error={phoneError}>
          <Controller
            control={phoneForm.control}
            name="phone"
            render={({ field }) => (
              <PhoneInput {...fieldAria("reset-phone", phoneError)} value={field.value} onChange={field.onChange} onBlur={field.onBlur} />
            )}
          />
        </Field>
        <Button type="submit" size="lg" className="h-10" disabled={phoneForm.formState.isSubmitting}>
          {dict.auth.sendCode}
        </Button>
      </form>
      <p className="text-center text-sm text-muted-foreground">
        <Link href={localePath(locale, "/login")} className="text-brand-soft underline underline-offset-4">
          {dict.nav.login}
        </Link>
      </p>
    </div>
  );
}
