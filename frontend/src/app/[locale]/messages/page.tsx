import { MessagesSquareIcon } from "lucide-react";
import { getDictionary } from "@/i18n/get-dictionary";

/** Suhbat tanlanmagan holat (kompyuterda o'ng ustun; telefonda bu ustun yashirin, faqat ro'yxat ko'rinadi). */
export default async function MessagesPage() {
  const { dict } = await getDictionary();
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center text-muted-foreground">
      <MessagesSquareIcon className="size-10" aria-hidden />
      <p className="text-sm">{dict.chat.selectHint}</p>
    </div>
  );
}
