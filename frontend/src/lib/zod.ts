import { z } from "zod";

/**
 * Loyihadagi yagona `zod` kirish nuqtasi (ESLint boshqa joydan import qilishni taqiqlaydi).
 *
 * Sayt CSP'si `eval` / `new Function`ga ruxsat bermaydi (F9a). Zod 4 obyekt sxemalarini tezlashtirish uchun birinchi
 * tekshiruvda `new Function("")` ni sinab ko'radi: xato ushlanadi va oddiy rejimga o'tadi, lekin brauzer baribir CSP
 * buzilishi deb hisobot beradi (konsol xatosi, `securitypolicyviolation`). `jitless` — sinovsiz, darhol oddiy rejim.
 * Shuning uchun sozlama sxemalar ishlatilishidan OLDIN qo'llanishi kerak — shu modul orqali import qilish buni kafolatlaydi.
 */
z.config({ jitless: true });

export { z };
