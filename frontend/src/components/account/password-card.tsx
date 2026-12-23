"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import type { z } from "@/lib/zod";
import { Field, fieldAria } from "@/components/auth/field";
import { FormError } from "@/components/auth/form-error";
import { authSchemas } from "@/components/auth/schemas";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useI18n } from "@/i18n/dictionary-provider";
import { localePath } from "@/i18n/paths";
import { useErrorMessage } from "@/i18n/use-error-message";
import { backendUrl, request } from "@/lib/api/browser";
import { SESSIONS_KEY } from "./sessions-card";

/**
 * Parolni o'zgartirish. Backend boshqa qurilmalardagi sessiyalarni yopadi, joriysi qoladi.
 * Paroli yo'q foydalanuvchi (faqat SMS bilan kirgan) uni tiklash sahifasi orqali o'rnatadi.
 */
export function PasswordCard({ hasPassword }: { hasPassword: boolean }) {
  const { locale, dict } = useI18n();
  const schemas = useMemo(() => authSchemas(dict), [dict]);
  const errorMessage = useErrorMessage();
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);

  const form = useForm<z.input<typeof schemas.changePassword>, unknown, z.output<typeof schemas.changePassword>>({
    resolver: zodResolver(schemas.changePassword),
    defaultValues: { current_password: "", new_password: "", confirm: "" },
  });
  const { errors, isSubmitting } = form.formState;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{dict.account.passwordSection}</CardTitle>
        {!hasPassword && <CardDescription>{dict.account.noPassword}</CardDescription>}
      </CardHeader>
      <CardContent>
        {hasPassword ? (
          <form
            noValidate
            className="grid gap-4"
            onSubmit={form.handleSubmit(async ({ current_password, new_password }) => {
              setError(null);
              try {
                await request<void>(backendUrl("/users/me/password"), {
                  method: "POST",
                  json: { current_password, new_password },
                });
                form.reset();
                toast.success(dict.account.passwordChanged);
                await queryClient.invalidateQueries({ queryKey: SESSIONS_KEY });
              } catch (err) {
                setError(errorMessage(err));
              }
            })}
          >
            <FormError message={error} />
            {/* Brauzerning parol menejeri uchun yashirin username maydoni kerak emas: autocomplete yetarli. */}
            <Field id="pw-current" label={dict.account.currentPassword} error={errors.current_password?.message}>
              <Input {...fieldAria("pw-current", errors.current_password?.message)} type="password" autoComplete="current-password" {...form.register("current_password")} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="pw-new" label={dict.auth.newPassword} error={errors.new_password?.message}>
                <Input {...fieldAria("pw-new", errors.new_password?.message)} type="password" autoComplete="new-password" {...form.register("new_password")} />
              </Field>
              <Field id="pw-confirm" label={dict.auth.confirmPassword} error={errors.confirm?.message}>
                <Input {...fieldAria("pw-confirm", errors.confirm?.message)} type="password" autoComplete="new-password" {...form.register("confirm")} />
              </Field>
            </div>
            <Button type="submit" className="justify-self-start" disabled={isSubmitting}>
              {dict.account.changePassword}
            </Button>
          </form>
        ) : (
          <Link href={localePath(locale, "/forgot-password")} className={buttonVariants({ variant: "outline" })}>
            {dict.account.setPassword}
          </Link>
        )}
      </CardContent>
    </Card>
  );
}
