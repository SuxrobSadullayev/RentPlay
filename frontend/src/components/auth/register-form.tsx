"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import type { z } from "@/lib/zod";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import type { Locale } from "@/i18n/config";
import { useI18n } from "@/i18n/dictionary-provider";
import { localePath } from "@/i18n/paths";
import { useErrorMessage } from "@/i18n/use-error-message";
import { authApi, type SendOtpOut } from "./api";
import { Field, fieldAria } from "./field";
import { FormError } from "./form-error";
import { OtpStep } from "./otp-step";
import { PhoneInput } from "./phone-input";
import { authSchemas } from "./schemas";
import { useAuthRedirect } from "./use-auth-redirect";

/**
 * Ro'yxatdan o'tish (TZ 7.1): ism, familiya, telefon, ixtiyoriy parol, shartlarga rozilik.
 * 1-qadam: ma'lumotlar tekshiriladi va SMS kod yuboriladi. 2-qadam: kod bilan birga hammasi backend'ga.
 */
export function RegisterForm() {
  const { locale, dict } = useI18n();
  const schemas = useMemo(() => authSchemas(dict), [dict]);
  const errorMessage = useErrorMessage();
  const onSuccess = useAuthRedirect();
  const [pending, setPending] = useState<{ data: z.output<typeof schemas.register>; delivery: SendOtpOut } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const form = useForm<z.input<typeof schemas.register>, unknown, z.output<typeof schemas.register>>({
    resolver: zodResolver(schemas.register),
    defaultValues: { first_name: "", last_name: "", phone: "", password: "", accept_terms: false },
  });
  const { errors } = form.formState;

  if (pending) {
    const { data } = pending;
    return (
      <OtpStep
        phone={data.phone}
        purpose="REGISTER"
        initialDelivery={pending.delivery}
        submitLabel={dict.auth.submitRegister}
        onBack={() => setPending(null)}
        onVerify={async (code) => {
          const result = await authApi.register({
            first_name: data.first_name,
            last_name: data.last_name,
            phone: data.phone,
            code,
            password: data.password === "" ? null : data.password,
            accept_terms: true,
          });
          onSuccess(result.user);
        }}
      />
    );
  }

  return (
    <div className="grid gap-6">
      <form
        noValidate
        className="grid gap-4"
        onSubmit={form.handleSubmit(async (data) => {
          setError(null);
          try {
            const result = await authApi.sendOtp(data.phone, "REGISTER");
            setPending({ data, delivery: result });
          } catch (err) {
            setError(errorMessage(err));
          }
        })}
      >
        <FormError message={error} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="reg-first" label={dict.auth.firstName} error={errors.first_name?.message}>
            <Input {...fieldAria("reg-first", errors.first_name?.message)} autoComplete="given-name" {...form.register("first_name")} />
          </Field>
          <Field id="reg-last" label={dict.auth.lastName} error={errors.last_name?.message}>
            <Input {...fieldAria("reg-last", errors.last_name?.message)} autoComplete="family-name" {...form.register("last_name")} />
          </Field>
        </div>
        <Field id="reg-phone" label={dict.auth.phone} error={errors.phone?.message}>
          <Controller
            control={form.control}
            name="phone"
            render={({ field }) => (
              <PhoneInput {...fieldAria("reg-phone", errors.phone?.message)} value={field.value} onChange={field.onChange} onBlur={field.onBlur} />
            )}
          />
        </Field>
        <Field id="reg-password" label={dict.auth.passwordOptional} error={errors.password?.message} hint={dict.auth.passwordHint}>
          <Input
            {...fieldAria("reg-password", errors.password?.message, dict.auth.passwordHint)}
            type="password"
            autoComplete="new-password"
            {...form.register("password")}
          />
        </Field>
        <div className="grid gap-1.5">
          <Controller
            control={form.control}
            name="accept_terms"
            render={({ field }) => (
              <label htmlFor="reg-terms" className="flex items-start gap-2.5 text-sm leading-snug">
                <Checkbox
                  id="reg-terms"
                  aria-labelledby="reg-terms-text"
                  checked={field.value}
                  onCheckedChange={(checked) => field.onChange(checked === true)}
                  aria-invalid={errors.accept_terms ? true : undefined}
                  aria-describedby={errors.accept_terms ? "reg-terms-error" : undefined}
                  className="mt-0.5"
                />
                <span id="reg-terms-text">{renderTerms(dict.auth.acceptTerms, dict.auth.termsLink, dict.auth.privacyLink, locale)}</span>
              </label>
            )}
          />
          {errors.accept_terms && (
            <p id="reg-terms-error" role="alert" className="text-xs text-destructive">
              {errors.accept_terms.message}
            </p>
          )}
        </div>
        <Button type="submit" size="lg" className="h-10" disabled={form.formState.isSubmitting}>
          {dict.auth.sendCode}
        </Button>
      </form>
      <p className="text-center text-sm text-muted-foreground">
        {dict.auth.haveAccount}{" "}
        <Link href={localePath(locale, "/login")} className="text-brand-soft underline underline-offset-4">
          {dict.nav.login}
        </Link>
      </p>
    </div>
  );
}

/** "{terms} va {privacy}ga roziman" → matn ichida havolalar. Yangi oynada ochiladi — forma to'ldirilgani yo'qolmaydi. */
function renderTerms(template: string, terms: string, privacy: string, locale: Locale) {
  const link = (href: string, label: string) => (
    <a key={href} href={localePath(locale, href)} target="_blank" rel="noopener" className="font-medium text-primary hover:underline">
      {label}
    </a>
  );
  return template.split(/(\{terms\}|\{privacy\})/).map((part) =>
    part === "{terms}" ? link("/terms", terms) : part === "{privacy}" ? link("/privacy", privacy) : part,
  );
}
