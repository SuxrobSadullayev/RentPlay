"use client";

import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";
import { CheckIcon, MessagesSquareIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { AdminPageHeader, EmptyRow, FilterTabs, LoadError, Pager, Pill, ReasonDialog, useAdminMutation, useUrlParams, useUserNames } from "@/components/admin/admin-ui";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { useI18n } from "@/i18n/dictionary-provider";
import { localePath } from "@/i18n/paths";
import { useErrorMessage } from "@/i18n/use-error-message";
import { backendUrl, request } from "@/lib/api/browser";
import { boolParam, isOwnCase, listQuery, pageParam, type AdminMessage, type MessageReport, type Page } from "@/lib/admin";
import { formatDateTime } from "@/lib/dates";
import { cn } from "@/lib/utils";

/**
 * Chat shikoyatlari (TZ 13): admin faqat shikoyat qilingan xabarni ko'radi. Butun chatni o'qish — alohida, sabab bilan
 * (backend audit jurnaliga `chat.admin_read` yozadi). Sukut bo'yicha — ko'rilmaganlar navbati.
 */
export function ReportsList({ actorId }: { actorId: string }) {
  const { dict } = useI18n();
  const t = dict.admin.reports;
  const url = useUrlParams();
  const raw = url.get("resolved");
  const resolved = raw === "all" ? undefined : (boolParam(raw) ?? "false");
  const page = pageParam(url.get("page"));
  const query = listQuery({ resolved }, page);

  const reports = useQuery({
    queryKey: ["admin", "reports", query],
    queryFn: () => request<Page<MessageReport>>(backendUrl(`/admin/message-reports?${query}`)),
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <AdminPageHeader title={t.title} text={t.text} />
      <div className="mb-4">
        <FilterTabs
          label={t.filter}
          value={raw === "all" ? "all" : (resolved ?? "false")}
          options={[
            { value: "false", label: t.open },
            { value: "true", label: t.resolved },
            { value: "all", label: t.all },
          ]}
          onChange={(value) => url.set({ resolved: value === "false" ? undefined : value })}
        />
      </div>
      {reports.isError && !reports.data ? (
        <LoadError onRetry={() => void reports.refetch()} />
      ) : !reports.data ? (
        <Skeleton className="h-80 rounded-2xl" />
      ) : reports.data.items.length === 0 ? (
        <EmptyRow />
      ) : (
        <>
          <ReportItems reports={reports.data.items} actorId={actorId} dimmed={reports.isPlaceholderData} />
          <Pager total={reports.data.total} page={page} onPage={(p) => url.set({ page: String(p) })} />
        </>
      )}
    </>
  );
}

/** Shikoyatlar kartochkalari — navbat sahifasida ham, foydalanuvchi profilidagi tarixda ham. */
export function ReportItems({ reports, actorId, dimmed }: { reports: MessageReport[]; actorId: string; dimmed?: boolean }) {
  const { locale, dict } = useI18n();
  const t = dict.admin.reports;
  const names = useUserNames(reports.flatMap((r) => [r.sender_id, r.reporter_id]));
  const [resolving, setResolving] = useState<MessageReport | null>(null);
  const [reading, setReading] = useState<MessageReport | null>(null);
  const resolve = useAdminMutation({
    fn: ({ id, note }: { id: string; note: string }) =>
      request<MessageReport>(backendUrl(`/admin/message-reports/${id}/resolve`), { method: "POST", json: { note } }),
    success: t.resolvedToast,
    invalidate: [["admin", "reports"], ["admin", "user-reports"]],
    onSuccess: () => setResolving(null),
  });

  const person = (id: string | null) =>
    id ? (
      <Link href={localePath(locale, `/admin/users/${id}`)} className="font-medium text-foreground underline-offset-2 hover:underline">
        {names(id) ?? "…"}
      </Link>
    ) : (
      "—"
    );

  return (
    <>
      <ul className={cn("space-y-3", dimmed && "opacity-60 transition-opacity")}>
        {reports.map((report) => (
          <li key={report.id} className="rounded-2xl border bg-white p-4 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-muted-foreground">{t.reason}</p>
                <p className="text-sm font-medium">{report.reason}</p>
                <p className="mt-3 text-xs font-semibold text-muted-foreground">{t.message}</p>
                <blockquote className="mt-1 rounded-xl bg-slate-50 px-3 py-2 text-sm whitespace-pre-line">
                  {report.message_body ?? <span className="text-muted-foreground">{t.imageOnly}</span>}
                </blockquote>
                <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                  <span>{t.sender}: {person(report.sender_id)}</span>
                  <span>{t.reporter}: {person(report.reporter_id)}</span>
                  <span>{formatDateTime(report.created_at, locale)}</span>
                </p>
                {report.resolved_at && (
                  <p className="mt-2 text-xs text-emerald-700">
                    {t.resolvedAt.replace("{date}", formatDateTime(report.resolved_at, locale))}
                    {report.resolution_note && <> — «{report.resolution_note}»</>}
                  </p>
                )}
              </div>
              <div className="flex shrink-0 flex-col gap-2">
                {report.resolved_at ? (
                  <Pill tone="ok">{t.resolved}</Pill>
                ) : isOwnCase(actorId, report.sender_id, report.reporter_id) ? (
                  <Pill tone="closed">{dict.admin.ownCaseShort}</Pill>
                ) : (
                  <Button size="sm" onClick={() => setResolving(report)}>
                    <CheckIcon />
                    {t.resolve}
                  </Button>
                )}
                <Button variant="outline" size="sm" onClick={() => setReading(report)}>
                  <MessagesSquareIcon />
                  {t.readChat}
                </Button>
              </div>
            </div>
          </li>
        ))}
      </ul>
      <ReasonDialog
        open={resolving !== null}
        kind="report"
        title={t.resolveTitle}
        text={t.resolveText}
        label={t.note}
        confirmLabel={t.resolve}
        pending={resolve.isPending}
        onConfirm={(note) => resolving && resolve.mutate({ id: resolving.id, note })}
        onClose={() => setResolving(null)}
      />
      <ChatReader report={reading} onClose={() => setReading(null)} />
    </>
  );
}

/** Chatni o'qish: avval sabab, keyin xabarlar. Har o'qish auditga yoziladi, shuning uchun keshlanmaydi va o'zi qayta so'ralmaydi. */
function ChatReader({ report, onClose }: { report: MessageReport | null; onClose: () => void }) {
  const { locale, dict } = useI18n();
  const t = dict.admin.reports;
  const errorMessage = useErrorMessage();
  const [messages, setMessages] = useState<AdminMessage[] | null>(null);
  const read = useMutation({
    mutationFn: ({ conversationId, reason }: { conversationId: string; reason: string }) =>
      request<AdminMessage[]>(backendUrl(`/admin/conversations/${conversationId}/messages?${new URLSearchParams({ reason })}`)),
    onSuccess: setMessages,
  });
  const names = useUserNames(messages?.map((m) => m.sender_id) ?? []);
  const close = () => {
    setMessages(null);
    read.reset();
    onClose();
  };

  return (
    <>
      <ReasonDialog
        open={report !== null && messages === null}
        kind="chatRead"
        title={t.readTitle}
        text={read.error ? `${t.readText} ${errorMessage(read.error)}` : t.readText}
        label={t.readReason}
        confirmLabel={t.readButton}
        pending={read.isPending}
        onConfirm={(reason) => report && read.mutate({ conversationId: report.conversation_id, reason })}
        onClose={close}
      />
      <Dialog open={messages !== null} onOpenChange={(open) => !open && close()}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{t.readTitle}</DialogTitle>
          </DialogHeader>
          {messages?.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t.readEmpty}</p>
          ) : (
            <ol className="space-y-2">
              {messages?.map((m) => (
                <li
                  key={m.id}
                  className={cn("rounded-xl px-3 py-2 text-sm", m.id === report?.message_id ? "bg-rose-50 ring-1 ring-rose-200" : "bg-slate-50")}
                >
                  <p className="text-xs text-muted-foreground">
                    <span className="font-semibold text-foreground">{names(m.sender_id) ?? "…"}</span> · {formatDateTime(m.created_at, locale)}
                    {m.was_masked && <> · {t.masked}</>}
                  </p>
                  {m.body && <p className="mt-0.5 whitespace-pre-line">{m.body}</p>}
                  {m.image && <p className="mt-0.5 text-muted-foreground">[{t.imageOnly}]</p>}
                </li>
              ))}
            </ol>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
