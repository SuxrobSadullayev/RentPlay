import type { Metadata, Viewport } from "next";
import { Inter, Manrope } from "next/font/google";
import { Footer } from "@/components/layout/footer";
import { Header } from "@/components/layout/header";
import { CursorGlow } from "@/components/cursor-glow";
import { Providers } from "@/components/providers";
import { locales } from "@/i18n/config";
import { DictionaryProvider } from "@/i18n/dictionary-provider";
import { getDictionary } from "@/i18n/get-dictionary";
import { SITE_URL } from "@/lib/site";
import "../globals.css";

// Kirill harflari (rus tili) uchun "cyrillic" subset ham yuklanadi.
const inter = Inter({ subsets: ["latin", "cyrillic"], variable: "--font-inter" });
const manrope = Manrope({ subsets: ["latin", "cyrillic"], variable: "--font-manrope" });

/** Ikkala til sahifalari build vaqtida oldindan tayyorlanadi (SSG/PPR). */
export function generateStaticParams() {
  return locales.map((locale) => ({ locale }));
}

export async function generateMetadata(): Promise<Metadata> {
  const { locale, dict } = await getDictionary();
  return {
    // Nisbiy canonical/og havolalari shu manzilga nisbatan to'liq URL bo'ladi.
    metadataBase: new URL(SITE_URL),
    title: { default: dict.meta.title, template: `%s — ${dict.meta.siteName}` },
    description: dict.meta.description,
    applicationName: dict.meta.siteName,
    openGraph: {
      siteName: dict.meta.siteName,
      locale: locale === "ru" ? "ru_RU" : "uz_UZ",
      type: "website",
    },
  };
}

export const viewport: Viewport = {
  themeColor: "#ffffff",
  colorScheme: "light",
};

export default async function RootLayout({ children }: LayoutProps<"/[locale]">) {
  const i18n = await getDictionary();

  return (
    <html lang={i18n.locale} className={`${inter.variable} ${manrope.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col bg-dots">
        <CursorGlow />
        <DictionaryProvider value={i18n}>
          <Providers>
            {/* Klaviatura foydalanuvchisi uchun birinchi Tab: menyuni chetlab, to'g'ridan-to'g'ri sahifa mazmuniga (WCAG 2.4.1). */}
            <a
              href="#main"
              className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[100] focus:rounded-full focus:bg-white focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-primary focus:shadow-lg focus:ring-3 focus:ring-ring/50 focus:outline-none"
            >
              {i18n.dict.nav.skipToContent}
            </a>
            <Header />
            <main id="main" tabIndex={-1} className="flex flex-1 flex-col outline-none">
              {children}
            </main>
            <Footer />
          </Providers>
        </DictionaryProvider>
      </body>
    </html>
  );
}
