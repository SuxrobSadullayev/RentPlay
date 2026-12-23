import type { Metadata } from "next";
import { Suspense } from "react";
import { ConversationList } from "@/components/chat/conversation-list";
import { MessagesShell } from "@/components/chat/messages-shell";
import { Skeleton } from "@/components/ui/skeleton";
import { getDictionary, getLocale } from "@/i18n/get-dictionary";
import { requireUser } from "@/lib/auth/session";

export async function generateMetadata(): Promise<Metadata> {
  const { dict } = await getDictionary();
  return { title: dict.chat.metaTitle, robots: { index: false } };
}

/** Xabarlar (TZ 13). Ma'lumotlar brauzerda BFF orqali yuklanadi va WebSocket orqali yangilanadi. */
export default function MessagesLayout({ children }: LayoutProps<"/[locale]/messages">) {
  return (
    <MessagesShell
      list={
        <Suspense fallback={<Skeleton className="m-3 h-40 rounded-2xl" />}>
          <List />
        </Suspense>
      }
    >
      {children}
    </MessagesShell>
  );
}

async function List() {
  const user = await requireUser(await getLocale(), "/messages");
  return <ConversationList userId={user.id} />;
}
