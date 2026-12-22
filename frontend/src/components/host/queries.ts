"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useI18n } from "@/i18n/dictionary-provider";
import { useErrorMessage } from "@/i18n/use-error-message";
import { backendUrl, request } from "@/lib/api/browser";
import type { OwnListing } from "@/lib/host-listings";

/** Host ma'lumotlari faqat brauzerda (BFF orqali) yuklanadi: shaxsiy, keshlanmaydi, amaldan keyin darhol yangilanadi. */
export const hostKeys = {
  listings: ["host-listings"] as const,
  listing: (id: string) => ["host-listing", id] as const,
  blocks: (id: string) => ["host-blocks", id] as const,
};

export type ListingCommand = "submit" | "pause" | "resume" | "archive";

/** Holat o'zgartiruvchi amallar (moderatsiyaga yuborish, pauza, qayta yoqish, o'chirish). */
export function useListingCommand(onDone?: (command: ListingCommand) => void) {
  const { dict } = useI18n();
  const errorMessage = useErrorMessage();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, command }: { id: string; command: ListingCommand }) =>
      command === "archive"
        ? request<undefined>(backendUrl(`/listings/${id}`), { method: "DELETE" })
        : request<OwnListing>(backendUrl(`/listings/${id}/${command}`), { method: "POST" }),
    onSuccess: (listing, { id, command }) => {
      if (listing) queryClient.setQueryData(hostKeys.listing(id), listing);
      void queryClient.invalidateQueries({ queryKey: hostKeys.listings });
      toast.success(command === "submit" ? dict.hostListing.publish.submitted : dict.host.done);
      onDone?.(command);
    },
    onError: (error) => toast.error(errorMessage(error)),
  });
}
