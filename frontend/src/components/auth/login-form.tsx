"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import type { z } from "@/lib/zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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

/** Kirish (TZ 7.2): telefon + SMS kod yoki telefon + parol. */
export function LoginForm() {
  const { locale, dict } = useI18n();

  return (
    <div className="grid gap-6">
      <Tabs defaultValue="otp">
        <TabsList className="grid w-full grid-cols-2">
          <TabsTrigger value="otp">{dict.auth.byCode}</TabsTrigger>
          <TabsTrigger value="password">{dict.auth.byPassword}</TabsTrigger>
        </TabsList>
        <TabsContent value="otp" className="pt-4">
          <OtpLogin />
        </TabsContent>
        <TabsContent value="password" className="pt-4">
          <PasswordLogin />
        </TabsContent>
      </Tabs>
      <p className="text-center text-sm text-muted-foreground">
        {dict.auth.noAccount}{" "}
        <Link href={localePath(locale, "/register")} className="text-brand-soft underline underline-offset-4">
          {dict.nav.register}
        </Link>
      </p>
    </div>
  );
}

function OtpLogin() {
  const { dict } = useI18n();
  const schemas = useMemo(() => authSchemas(dict), [dict]);
  const errorMessage = useErrorMessage();
  const onSuccess = useAuthRedirect();
  const [sent, setSent] = useState<{ phone: string; delivery: SendOtpOut } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const form = useForm<z.input<typeof schemas.phoneOnly>, unknown, z.output<typeof schemas.phoneOnly>>({
    resolver: zodResolver(schemas.phoneOnly),
    defaultValues: { phone: "" },
  });

  if (sent) {
    return (
      <OtpStep
        phone={sent.phone}
        purpose="LOGIN"
        initialDelivery={sent.delivery}
        submitLabel={dict.auth.submitLogin}
        onBack={() => setSent(null)}
        onVerify={async (code) => onSuccess((await authApi.verifyOtp(sent.phone, code)).user)}
      />
    );
  }

  const phoneError = form.formState.errors.phone?.message;
  return (
    <form
      noValidate
      className="grid gap-4"
      onSubmit={form.handleSubmit(async ({ phone }) => {
        setError(null);
        try {
          const result = await authApi.sendOtp(phone, "LOGIN");
          setSent({ phone, delivery: result });
        } catch (err) {
          setError(errorMessage(err));
        }
      })}
    >
      <FormError message={error} />
      <Field id="login-otp-phone" label={dict.auth.phone} error={phoneError}>
        <Controller
          control={form.control}
          name="phone"
          render={({ field }) => (
            <PhoneInput {...fieldAria("login-otp-phone", phoneError)} value={field.value} onChange={field.onChange} onBlur={field.onBlur} />
          )}
        />
      </Field>
      <Button type="submit" size="lg" className="h-10" disabled={form.formState.isSubmitting}>
        {dict.auth.sendCode}
      </Button>
    </form>
  );
}

function PasswordLogin() {
  const { locale, dict } = useI18n();
  const schemas = useMemo(() => authSchemas(dict), [dict]);
  const errorMessage = useErrorMessage();
  const onSuccess = useAuthRedirect();
  const [error, setError] = useState<string | null>(null);

  const form = useForm<z.input<typeof schemas.passwordLogin>, unknown, z.output<typeof schemas.passwordLogin>>({
    resolver: zodResolver(schemas.passwordLogin),
    defaultValues: { phone: "", password: "" },
  });
  const { errors } = form.formState;

  return (
    <form
      noValidate
      className="grid gap-4"
      onSubmit={form.handleSubmit(async ({ phone, password }) => {
        setError(null);
        try {
          onSuccess((await authApi.login(phone, password)).user);
        } catch (err) {
          setError(errorMessage(err));
          form.resetField("password");
        }
      })}
    >
      <FormError message={error} />
      <Field id="login-phone" label={dict.auth.phone} error={errors.phone?.message}>
        <Controller
          control={form.control}
          name="phone"
          render={({ field }) => (
            <PhoneInput {...fieldAria("login-phone", errors.phone?.message)} value={field.value} onChange={field.onChange} onBlur={field.onBlur} />
          )}
        />
      </Field>
      <Field id="login-password" label={dict.auth.password} error={errors.password?.message}>
        <Input
          {...fieldAria("login-password", errors.password?.message)}
          type="password"
          autoComplete="current-password"
          {...form.register("password")}
        />
      </Field>
      <Link href={localePath(locale, "/forgot-password")} className="-mt-2 justify-self-end text-sm text-brand-soft hover:underline">
        {dict.auth.forgotLink}
      </Link>
      <Button type="submit" size="lg" className="h-10" disabled={form.formState.isSubmitting}>
        {dict.auth.submitLogin}
      </Button>
    </form>
  );
}
