/**
 * Content-Security-Policy (TZ 18 xavfsizlik): brauzerga "bu sahifada qaysi manbadan nima yuklash mumkin"ligini aytadi.
 * Asosiy foydasi — XSS: hujumchi sahifaga `<script>` qo'sha olsa ham, brauzer uni ishga tushirmaydi.
 *
 * Skriptlarga uch xil ruxsat:
 * - `'self'` — saytning o'z fayllari (`/_next/static/chunks/*.js`). Begona domendan skript yuklab bo'lmaydi.
 * - `'nonce-…'` — har so'rovda yangi tasodifiy qiymat; Next.js so'rov paytida chiqaradigan inline skriptlarga uni
 *   o'zi qo'yadi (proxy so'rov sarlavhasidan o'qib oladi). Hujumchi nonce'ni oldindan bila olmaydi.
 * - hash — build paytida tayyorlangan statik qobiqdagi (PPR) bitta doimiy React skripti. Qobiq bir marta
 *   yaratiladi, unga so'rovning nonce'i tusha olmaydi; shuning uchun `'strict-dynamic'` ishlatilmaydi (u `'self'`ni
 *   o'chirib, qobiq chunk'larini bloklab qo'yardi).
 *
 * Uslublar (style) uchun nonce emas, `'unsafe-inline'`: React/Base UI `style="..."` atributlarini ishlatadi, ularni
 * nonce bilan ruxsat berib bo'lmaydi. Uslub orqali kod bajarib bo'lmaydi, shuning uchun bu kichik yon berish.
 */

/** Statik qobiqdagi React skripti: `requestAnimationFrame(function(){$RT=performance.now()});` (csp.test.ts tekshiradi). */
export const SHELL_SCRIPT_HASHES = ["sha256-7mu4H06fwDCjmnxxr/xNHyuQC6pLTHr4M2E4jXw5WZs="];

export function contentSecurityPolicy(nonce: string, { dev, https }: { dev: boolean; https: boolean }): string {
  const directives: [string, ...string[]][] = [
    ["default-src", "'self'"],
    // Dev rejimida React xato stek'larini tiklash uchun eval ishlatadi; production'da kerak emas.
    ["script-src", "'self'", `'nonce-${nonce}'`, ...SHELL_SCRIPT_HASHES.map((h) => `'${h}'`), ...(dev ? ["'unsafe-eval'"] : [])],
    ["style-src", "'self'", "'unsafe-inline'"],
    // E'lon rasmlari o'z domenimizdan (/media), yuklanayotgan rasm ko'rinishi — blob:, kichik ikonkalar — data:.
    ["img-src", "'self'", "blob:", "data:"],
    ["font-src", "'self'"],
    // API (BFF), imzolangan fayllar va WebSocket (/api/v1/ws) — hammasi saytning o'z domenida.
    ["connect-src", "'self'"],
    ["object-src", "'none'"],
    ["base-uri", "'self'"],
    ["form-action", "'self'"],
    ["frame-ancestors", "'none'"],
    ...(https ? ([["upgrade-insecure-requests"]] as [string][]) : []),
  ];
  return directives.map((parts) => parts.join(" ")).join("; ");
}

/** Har so'rov uchun yangi, taxmin qilib bo'lmaydigan nonce (128 bit, base64). */
export function createNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes));
}
