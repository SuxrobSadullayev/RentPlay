import type { Metadata } from "next";
import { InfoPage } from "@/components/info/info-page";
import { INFO_UPDATED, infoContent } from "@/content/info";
import { formatMessage } from "@/i18n/format-message";
import { getDictionary } from "@/i18n/get-dictionary";
import { localePath } from "@/i18n/paths";
import { formatDay } from "@/lib/dates";

export async function generateMetadata(): Promise<Metadata> {
  const { locale, dict } = await getDictionary();
  return { title: dict.info.privacyTitle, description: dict.info.privacyDescription, alternates: { canonical: localePath(locale, "/privacy") } };
}

export default async function PrivacyPage() {
  const { locale, dict } = await getDictionary();
  return (
    <InfoPage title={dict.info.privacyTitle} lead={formatMessage(dict.info.updated, { date: `${formatDay(INFO_UPDATED, locale)} ${INFO_UPDATED.slice(0, 4)}` })} note={dict.info.draftNote}>
      <div className="grid gap-7">
        {infoContent.privacy[locale].map((section) => (
          <section key={section.title}>
            <h2 className="mb-2 text-lg font-bold">{section.title}</h2>
            {section.body.map((p) => (
              <p key={p} className="mt-2 text-sm leading-relaxed text-foreground/85">{p}</p>
            ))}
          </section>
        ))}
      </div>
    </InfoPage>
  );
}
