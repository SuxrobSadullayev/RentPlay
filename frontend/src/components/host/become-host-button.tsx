"use client";

import { useMutation } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n/dictionary-provider";
import { useErrorMessage } from "@/i18n/use-error-message";
import { backendUrl, request } from "@/lib/api/browser";

/** TZ 2.3: alohida akkaunt ochmasdan ijaraga beruvchi bo'lish. Rol berilgach, sahifa server tomonda qayta chiziladi. */
export function BecomeHostButton() {
  const { dict } = useI18n();
  const router = useRouter();
  const errorMessage = useErrorMessage();
  const mutation = useMutation({
    mutationFn: () => request(backendUrl("/users/me/become-host"), { method: "POST" }),
    onSuccess: () => {
      toast.success(dict.host.becomeHostDone);
      router.refresh();
    },
    onError: (error) => toast.error(errorMessage(error)),
  });
  return (
    <Button size="lg" disabled={mutation.isPending} onClick={() => mutation.mutate()}>
      {dict.host.becomeHost}
    </Button>
  );
}
