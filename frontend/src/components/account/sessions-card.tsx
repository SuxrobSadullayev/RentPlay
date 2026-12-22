"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { MonitorSmartphoneIcon } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useI18n } from "@/i18n/dictionary-provider";
import { formatMessage } from "@/i18n/format-message";
import { useErrorMessage } from "@/i18n/use-error-message";
import type { components } from "@/lib/api/schema";
import { backendUrl, request } from "@/lib/api/browser";
import { formatDateTime } from "@/lib/dates";
import { describeUserAgent } from "@/lib/user-agent";

type Session = components["schemas"]["SessionOut"];
export const SESSIONS_KEY = ["auth", "sessions"] as const;

/** Faol sessiyalar (TZ 7.4 session management): qaysi qurilmalardan kirilgan, keraksizini yopish. */
export function SessionsCard() {
  const { locale, dict } = useI18n();
  const errorMessage = useErrorMessage();
  const queryClient = useQueryClient();

  const sessions = useQuery({
    queryKey: SESSIONS_KEY,
    queryFn: () => request<Session[]>(backendUrl("/auth/sessions")),
  });

  const end = useMutation({
    mutationFn: (id: string) => request<void>(backendUrl(`/auth/sessions/${id}`), { method: "DELETE" }),
    onSuccess: () => {
      toast.success(dict.account.sessionEnded);
      return queryClient.invalidateQueries({ queryKey: SESSIONS_KEY });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>{dict.account.sessions}</CardTitle>
        <CardDescription>{dict.account.sessionsHint}</CardDescription>
      </CardHeader>
      <CardContent>
        {sessions.isPending ? (
          <div className="grid gap-3">
            <Skeleton className="h-14" />
            <Skeleton className="h-14" />
          </div>
        ) : sessions.isError ? (
          <div className="flex items-center justify-between gap-3 text-sm">
            <p className="text-destructive">{errorMessage(sessions.error)}</p>
            <Button variant="outline" size="sm" onClick={() => void sessions.refetch()}>
              {dict.errors.retry}
            </Button>
          </div>
        ) : (
          <ul className="divide-y">
            {sessions.data.map((s) => (
              <li key={s.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                <MonitorSmartphoneIcon className="size-5 shrink-0 text-muted-foreground" aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm" title={s.user_agent ?? undefined}>
                    {describeUserAgent(s.user_agent) ?? dict.account.unknownDevice}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {[s.ip_address, formatMessage(dict.account.lastActive, { date: formatDateTime(s.updated_at, locale) })]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </div>
                {s.is_current ? (
                  <Badge>{dict.account.currentSession}</Badge>
                ) : (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={end.isPending && end.variables === s.id}
                    onClick={() => end.mutate(s.id)}
                  >
                    {dict.account.endSession}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
