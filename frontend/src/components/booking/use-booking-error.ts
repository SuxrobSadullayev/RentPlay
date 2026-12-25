"use client";

import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useErrorMessage } from "@/i18n/use-error-message";
import { ApiError } from "@/lib/api/errors";
import { bookingKey } from "@/lib/bookings";

/**
 * Bron amalidagi xato: foydalanuvchiga xabar. Bron serverda o'zgarib ulgurgan bo'lsa (409 — boshqa tomon amal
 * qilgan, muddat tugagan; EXPECTED_REFUND_REQUIRED — shu orada to'lov o'tgan), ekrandagi bron eskirgan: qayta yuklaymiz.
 */
export function useBookingError(bookingId: string): (error: unknown) => void {
  const errorMessage = useErrorMessage();
  const queryClient = useQueryClient();
  return (error) => {
    toast.error(errorMessage(error));
    if (error instanceof ApiError && (error.status === 409 || error.code === "EXPECTED_REFUND_REQUIRED")) {
      void queryClient.invalidateQueries({ queryKey: bookingKey(bookingId), exact: true });
      void queryClient.invalidateQueries({ queryKey: ["bookings"] });
    }
  };
}
