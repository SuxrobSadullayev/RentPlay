import { redirect } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { getLocale } from "@/i18n/get-dictionary";
import { localePath } from "@/i18n/paths";
import { getCurrentUser } from "@/lib/auth/session";

/**
 * Kirish / ro'yxatdan o'tish / parolni tiklash sahifalari uchun umumiy ramka.
 * Allaqachon kirgan foydalanuvchi bu sahifalarni ochsa — hisob sahifasiga yo'naltiriladi.
 */
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-1 items-start justify-center px-4 py-12 sm:py-20">
      <div className="w-full max-w-md rounded-3xl border bg-white p-6 shadow-xl shadow-slate-900/5 sm:p-8">
        {children}
      </div>
      {/* Cookie o'qish so'rov vaqtidagi ma'lumot: Suspense ichida, sahifaning qolgan qismi kutmaydi. */}
      <Suspense fallback={null}>
        <RedirectIfSignedIn />
      </Suspense>
    </div>
  );
}

async function RedirectIfSignedIn() {
  const user = await getCurrentUser();
  if (user) redirect(localePath(await getLocale(), "/account"));
  return null;
}
