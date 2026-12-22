"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { useI18n } from "@/i18n/dictionary-provider";
import { formatMessage } from "@/i18n/format-message";
import { localePath } from "@/i18n/paths";
import { safeNextPath } from "@/lib/auth/safe-redirect";
import type { UserOut } from "./api";

/** Muvaffaqiyatli kirgandan keyin: salomlashish va `?next=` (xavfsiz bo'lsa) yoki hisob sahifasiga o'tish. */
export function useAuthRedirect() {
  const { locale, dict } = useI18n();
  const router = useRouter();
  const searchParams = useSearchParams();

  return (user: UserOut) => {
    toast.success(formatMessage(dict.auth.welcome, { name: user.first_name }));
    router.replace(safeNextPath(searchParams.get("next"), localePath(locale, "/account")));
    // Header va boshqa Server Component'lar yangi cookie bilan qayta chizilsin.
    router.refresh();
  };
}
