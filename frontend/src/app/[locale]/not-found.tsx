import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { getDictionary } from "@/i18n/get-dictionary";
import { localePath } from "@/i18n/paths";

export default async function NotFound() {
  const { locale, dict } = await getDictionary();
  return (
    <div className="mx-auto flex max-w-md flex-1 flex-col items-center justify-center gap-4 px-4 py-24 text-center">
      <p className="font-heading text-6xl font-extrabold text-primary">404</p>
      <h1 className="text-2xl font-bold">{dict.notFound.title}</h1>
      <p className="text-muted-foreground">{dict.notFound.text}</p>
      <Link href={localePath(locale, "/")} className={buttonVariants()}>
        {dict.notFound.back}
      </Link>
    </div>
  );
}
