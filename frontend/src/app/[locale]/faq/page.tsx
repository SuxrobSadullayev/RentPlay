import type { Metadata } from "next";
import { InfoPage } from "@/components/info/info-page";
import { infoContent } from "@/content/info";
import { getDictionary } from "@/i18n/get-dictionary";
import { localePath } from "@/i18n/paths";

export async function generateMetadata(): Promise<Metadata> {
  const { locale, dict } = await getDictionary();
  return { title: dict.info.faqTitle, description: dict.info.faqDescription, alternates: { canonical: localePath(locale, "/faq") } };
}

/** FAQ (TZ 3.1). Javoblar `<details>` ichida — JavaScript'siz ochiladi, qidiruv tizimlari ham o'qiydi. */
export default async function FaqPage() {
  const { locale, dict } = await getDictionary();
  return (
    <InfoPage title={dict.info.faqTitle} lead={dict.info.faqDescription}>
      <div className="divide-y">
        {infoContent.faq[locale].map(({ q, a }) => (
          <details key={q} className="group py-4 first:pt-0 last:pb-0">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-semibold [&::-webkit-details-marker]:hidden">
              {q}
              <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-accent text-primary transition group-open:rotate-45" aria-hidden>
                +
              </span>
            </summary>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{a}</p>
          </details>
        ))}
      </div>
    </InfoPage>
  );
}
