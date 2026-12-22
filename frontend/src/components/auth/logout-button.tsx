"use client";

import { useQueryClient } from "@tanstack/react-query";
import { LogOutIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type ComponentProps } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n/dictionary-provider";
import { localePath } from "@/i18n/paths";
import { useErrorMessage } from "@/i18n/use-error-message";
import { authApi } from "./api";

/** Chiqish: sessiya backend'da yopiladi, cookie'lar o'chiriladi, client keshi tozalanadi. */
export function useLogout() {
  const { locale } = useI18n();
  const router = useRouter();
  const queryClient = useQueryClient();
  const errorMessage = useErrorMessage();
  const [pending, setPending] = useState(false);

  async function logout() {
    setPending(true);
    try {
      await authApi.logout();
      // Boshqa foydalanuvchi shu brauzerda kirsa, avvalgi ma'lumotlar ko'rinmasin.
      queryClient.clear();
      router.replace(localePath(locale, "/"));
      router.refresh();
    } catch (err) {
      toast.error(errorMessage(err));
      setPending(false);
    }
  }

  return { logout, pending };
}

export function LogoutButton(props: Omit<ComponentProps<typeof Button>, "onClick">) {
  const { dict } = useI18n();
  const { logout, pending } = useLogout();
  return (
    <Button variant="outline" {...props} disabled={pending} onClick={() => void logout()}>
      <LogOutIcon />
      {dict.auth.logout}
    </Button>
  );
}
