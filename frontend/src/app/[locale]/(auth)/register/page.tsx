import type { Metadata } from "next";
import { Suspense } from "react";
import { RegisterForm } from "@/components/auth/register-form";
import { getDictionary } from "@/i18n/get-dictionary";

export async function generateMetadata(): Promise<Metadata> {
  const { dict } = await getDictionary();
  return { title: dict.auth.registerTitle, robots: { index: false } };
}

export default async function Page() {
  const { dict } = await getDictionary();
  return (
    <>
      <div className="mb-6 space-y-1.5">
        <h1 className="text-2xl font-bold">{dict.auth.registerTitle}</h1>
        <p className="text-sm text-muted-foreground">{dict.auth.registerSubtitle}</p>
      </div>
      {/* Forma ?next= parametrini o'qiydi (so'rov vaqtidagi ma'lumot) — shuning uchun Suspense. */}
      <Suspense>
        <RegisterForm />
      </Suspense>
    </>
  );
}
