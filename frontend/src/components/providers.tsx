"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { Toaster } from "@/components/ui/sonner";

/**
 * Brauzer tomonidagi umumiy "provayderlar".
 * TanStack Query — client'dagi so'rovlar keshi (bronlar ro'yxati, chat, bildirishnomalar):
 * bir xil ma'lumotni qayta-qayta so'ramaydi va mutatsiyadan keyin kerakli ro'yxatni yangilaydi.
 * QueryClient `useState` ichida: har bir foydalanuvchiga alohida, renderlar orasida bir xil.
 */
export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: false },
        },
      }),
  );

  return (
    <QueryClientProvider client={queryClient}>
      {children}
      <Toaster position="top-center" richColors />
    </QueryClientProvider>
  );
}
