import { z } from "@/lib/zod";
import type { Dictionary } from "@/i18n/dictionaries/uz";
import { normalizeUzPhone } from "@/lib/phone";

/**
 * Forma qoidalari — backend Pydantic sxemalari bilan bir xil (auth/schemas.py).
 * Brauzerdagi tekshiruv foydalanuvchiga tez javob berish uchun; asosiy himoya baribir backend'da.
 * Xato matnlari tanlangan tilda bo'lishi uchun sxemalar lug'at bilan quriladi.
 */
export function authSchemas(dict: Dictionary) {
  const v = dict.validation;
  const phone = z
    .string()
    .refine((value) => normalizeUzPhone(value) !== null, v.phone)
    .transform((value) => normalizeUzPhone(value) as string);
  const password = z.string().min(8, v.passwordMin).max(128, v.passwordMax);
  const name = z.string().trim().min(1, v.required).max(60, v.nameMax);
  const code = z.string().regex(/^\d{6}$/, v.code);

  return {
    phone,
    code,
    password,
    phoneOnly: z.object({ phone }),
    passwordLogin: z.object({ phone, password: z.string().min(1, v.required).max(128, v.passwordMax) }),
    register: z.object({
      first_name: name,
      last_name: name,
      phone,
      // Bo'sh qoldirilsa — parolsiz (faqat SMS bilan kirish).
      password: z.union([z.literal(""), password]),
      accept_terms: z.boolean().refine((x) => x, v.terms),
    }),
    // Parolni tiklash: kod OtpStep'da alohida, bu yerda faqat yangi parol va uning takrori.
    newPassword: z
      .object({ new_password: password, confirm: z.string() })
      .refine((d) => d.new_password === d.confirm, { message: v.passwordsMismatch, path: ["confirm"] }),
    changePassword: z
      .object({ current_password: z.string().min(1, v.required), new_password: password, confirm: z.string() })
      .refine((d) => d.new_password === d.confirm, { message: v.passwordsMismatch, path: ["confirm"] }),
    profile: z.object({ first_name: name, last_name: name }),
  };
}
