import { Suspense } from "react";
import { ChatThread } from "@/components/chat/chat-thread";
import { Skeleton } from "@/components/ui/skeleton";
import { getLocale } from "@/i18n/get-dictionary";
import { requireUser } from "@/lib/auth/session";

/** Bitta suhbat. Begona yoki mavjud bo'lmagan suhbat — backend 404 (CONVERSATION_NOT_FOUND), oynada xato ko'rinadi. */
export default function ConversationPage({ params }: PageProps<"/[locale]/messages/[id]">) {
  // data-chat-open — telefonda ro'yxat o'rniga suhbat ko'rinsin (MessagesShell).
  return (
    <div data-chat-open className="flex min-h-0 flex-1 flex-col">
      <Suspense fallback={<Skeleton className="m-5 h-64 rounded-2xl" />}>
        <Content params={params} />
      </Suspense>
    </div>
  );
}

async function Content({ params }: { params: PageProps<"/[locale]/messages/[id]">["params"] }) {
  const { id } = await params;
  const user = await requireUser(await getLocale(), `/messages/${id}`);
  return <ChatThread key={id} conversationId={id} userId={user.id} />;
}
