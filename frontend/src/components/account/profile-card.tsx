"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import type { z } from "@/lib/zod";
import type { UserOut } from "@/components/auth/api";
import { Field, fieldAria } from "@/components/auth/field";
import { FormError } from "@/components/auth/form-error";
import { authSchemas } from "@/components/auth/schemas";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useI18n } from "@/i18n/dictionary-provider";
import { useErrorMessage } from "@/i18n/use-error-message";
import { backendUrl, request } from "@/lib/api/browser";
import { formatDate } from "@/lib/dates";
import { formatUzPhone } from "@/lib/phone";

export function ProfileCard({ user }: { user: UserOut }) {
  const { locale, dict } = useI18n();
  const schemas = useMemo(() => authSchemas(dict), [dict]);
  const errorMessage = useErrorMessage();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  const form = useForm<z.input<typeof schemas.profile>, unknown, z.output<typeof schemas.profile>>({
    resolver: zodResolver(schemas.profile),
    defaultValues: { first_name: user.first_name, last_name: user.last_name },
  });
  const { errors, isDirty, isSubmitting } = form.formState;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{dict.account.profile}</CardTitle>
        <CardDescription>{dict.account.profileHint}</CardDescription>
      </CardHeader>
      <CardContent>
        <form
          noValidate
          className="grid gap-4"
          onSubmit={form.handleSubmit(async (values) => {
            setError(null);
            try {
              const updated = await request<UserOut>(backendUrl("/users/me"), { method: "PATCH", json: values });
              form.reset({ first_name: updated.first_name, last_name: updated.last_name });
              toast.success(dict.account.saved);
              router.refresh(); // header'dagi ism ham yangilansin
            } catch (err) {
              setError(errorMessage(err));
            }
          })}
        >
          <FormError message={error} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="profile-first" label={dict.auth.firstName} error={errors.first_name?.message}>
              <Input {...fieldAria("profile-first", errors.first_name?.message)} autoComplete="given-name" {...form.register("first_name")} />
            </Field>
            <Field id="profile-last" label={dict.auth.lastName} error={errors.last_name?.message}>
              <Input {...fieldAria("profile-last", errors.last_name?.message)} autoComplete="family-name" {...form.register("last_name")} />
            </Field>
          </div>
          <Field id="profile-phone" label={dict.auth.phone} hint={dict.account.phoneReadonly}>
            <Input {...fieldAria("profile-phone", undefined, dict.account.phoneReadonly)} value={formatUzPhone(user.phone)} readOnly disabled />
          </Field>
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <div className="grid gap-1.5">
              <dt className="text-muted-foreground">{dict.account.roles}</dt>
              <dd className="flex flex-wrap gap-1.5">
                {user.roles.map((role) => (
                  <Badge key={role} variant="secondary">
                    {dict.roles[role]}
                  </Badge>
                ))}
              </dd>
            </div>
            <div className="grid gap-1.5">
              <dt className="text-muted-foreground">{dict.account.memberSince}</dt>
              <dd>{formatDate(user.created_at, locale)}</dd>
            </div>
          </dl>
          <Button type="submit" className="justify-self-start" disabled={!isDirty || isSubmitting}>
            {dict.account.save}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
