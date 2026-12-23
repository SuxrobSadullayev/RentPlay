"use client";

import { MessageCircleIcon } from "lucide-react";
import Link from "next/link";
import { useConversations } from "@/components/chat/conversation-list";
import { CountBadge } from "@/components/notifications/count-badge";
import { NotificationBell } from "@/components/notifications/notification-bell";
import { RealtimeConnector } from "@/components/realtime/realtime";
import { buttonVariants } from "@/components/ui/button";
import { useI18n } from "@/i18n/dictionary-provider";
import { localePath } from "@/i18n/paths";
import { totalUnread } from "@/lib/chat";
import { cn } from "@/lib/utils";

/**
 * Kirgan foydalanuvchi uchun header'dagi "Xabarlar" va qo'ng'iroqcha, hamda butun sayt uchun bitta
 * real vaqt ulanishi. Chiqilganda header bu komponentsiz render bo'ladi — ulanish o'zi yopiladi.
 */
export function HeaderInbox({ userId }: { userId: string }) {
  const { locale, dict } = useI18n();
  const conversations = useConversations();
  const unread = totalUnread(conversations.data);

  return (
    <div className="flex items-center gap-1">
      <RealtimeConnector userId={userId} />
      <Link
        href={localePath(locale, "/messages")}
        aria-label={unread > 0 ? `${dict.nav.messages} (${unread})` : dict.nav.messages}
        className={cn(
          buttonVariants({ variant: "ghost", size: "icon-lg" }),
          "relative rounded-full overlay:text-white overlay:hover:bg-white/15",
        )}
      >
        <MessageCircleIcon />
        <CountBadge count={unread} />
      </Link>
      <NotificationBell />
    </div>
  );
}
