"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftIcon, BanIcon, ShieldCheckIcon, ShieldOffIcon, UnlockIcon } from "lucide-react";
import Link from "next/link";
import { useId, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { adminUserKey, ConfirmDialog, LoadError, Pill, RoleBadges, UserStatusBadge, useUserNames } from "@/components/admin/admin-ui";
import { ReportItems } from "@/components/admin/reports-list";
import { selectClass, textareaClass } from "@/components/host/form-steps";
import { Button, buttonVariants } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { useI18n } from "@/i18n/dictionary-provider";
import { localePath } from "@/i18n/paths";
import { useErrorMessage } from "@/i18n/use-error-message";
import { backendUrl, request } from "@/lib/api/browser";
import {
  BLOCK_DAYS,
  blockPayload,
  isSuperAdmin,
  roleActions,
  statusBlockReason,
  type AdminUser,
  type AuditLog,
  type BlockDays,
  type MessageReport,
  type Page,
  type Role,
} from "@/lib/admin";
import { formatDate, formatDateTime } from "@/lib/dates";
import { formatUzPhone } from "@/lib/phone";
import { cn } from "@/lib/utils";

export type Actor = { id: string; roles: Role[] };

const fetchUser = (id: string) => request<AdminUser>(backendUrl(`/admin/users/${id}`));

/** TZ 16.2: profil, holatni o'zgartirish (bloklash muddati bilan), admin roli va amallar tarixi. */
export function UserDetail({ userId, actor }: { userId: string; actor: Actor }) {
  const { locale, dict } = useI18n();
  const t = dict.admin.users;
  const user = useQuery({ queryKey: adminUserKey(userId), queryFn: () => fetchUser(userId) });

  return (
    <div className="space-y-6">
      <Link href={localePath(locale, "/admin/users")} className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeftIcon className="size-4" aria-hidden />
        {t.back}
      </Link>
      {user.isError ? (
        <LoadError onRetry={() => void user.refetch()} />
      ) : !user.data ? (
        <Skeleton className="h-72 rounded-3xl" />
      ) : (
        <>
          <Profile user={user.data} />
          <StatusCard user={user.data} actor={actor} />
          <ReportsHistory userId={userId} />
          {isSuperAdmin(actor.roles) && <RolesCard user={user.data} actor={actor} />}
          {isSuperAdmin(actor.roles) && <History userId={userId} />}
        </>
      )}
    </div>
  );
}

function Card({ title, text, children }: { title: string; text?: string; children: ReactNode }) {
  return (
    <section className="rounded-3xl border bg-white p-5 shadow-sm sm:p-6">
      <h2 className="text-lg font-bold">{title}</h2>
      {text && <p className="mt-1 text-sm text-muted-foreground">{text}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Profile({ user }: { user: AdminUser }) {
  const { locale, dict } = useI18n();
  const t = dict.admin.users;
  const rows: [string, ReactNode][] = [
    [t.fields.id, <code key="id" className="text-xs break-all">{user.id}</code>],
    [t.fields.phoneVerified, user.phone_verified ? dict.admin.yes : dict.admin.no],
    [t.fields.password, user.has_password ? dict.admin.yes : dict.admin.no],
    [t.fields.created, formatDateTime(user.created_at, locale)],
    [t.fields.updated, formatDateTime(user.updated_at, locale)],
  ];
  if (user.status === "BLOCKED") {
    rows.push([t.fields.statusReason, user.status_reason ?? "—"]);
    rows.push([t.fields.blockedUntil, user.blocked_until ? formatDateTime(user.blocked_until, locale) : t.forever]);
  }
  return (
    <section className="rounded-3xl border bg-white p-5 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold">
            {user.first_name} {user.last_name}
          </h1>
          <p className="mt-1 text-muted-foreground tabular-nums">{formatUzPhone(user.phone)}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <UserStatusBadge status={user.status} />
          <RoleBadges roles={user.roles} />
        </div>
      </div>
      {user.status === "BLOCKED" && user.is_active && (
        <p className="mt-4 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">{t.blockExpired}</p>
      )}
      <dl className="mt-5 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="mt-0.5 font-medium">{value}</dd>
          </div>
        ))}
      </dl>
      {user.roles.includes("HOST") && (
        <Link
          href={localePath(locale, `/admin/listings?status=all&owner_id=${user.id}`)}
          className={cn(buttonVariants({ variant: "outline", size: "sm" }), "mt-5")}
        >
          {dict.admin.reports.listingsLink}
        </Link>
      )}
    </section>
  );
}

function useUserMutation<V>(userId: string, fn: (vars: V) => Promise<AdminUser>, success: string, onDone: () => void) {
  const queryClient = useQueryClient();
  const errorMessage = useErrorMessage();
  return useMutation({
    mutationFn: fn,
    onSuccess: (user) => {
      queryClient.setQueryData(adminUserKey(userId), user);
      // Ro'yxat, dashboard va tarix eskirdi.
      void queryClient.invalidateQueries({ queryKey: ["admin", "users"] });
      void queryClient.invalidateQueries({ queryKey: ["admin", "dashboard"] });
      void queryClient.invalidateQueries({ queryKey: ["admin", "audit", userId] });
      toast.success(success);
      onDone();
    },
    onError: (error) => toast.error(errorMessage(error)),
  });
}

function StatusCard({ user, actor }: { user: AdminUser; actor: Actor }) {
  const { dict } = useI18n();
  const t = dict.admin.users;
  const [dialog, setDialog] = useState<"block" | "unblock" | null>(null);
  const close = () => setDialog(null);
  const unblock = useUserMutation(
    user.id,
    () => request<AdminUser>(backendUrl(`/admin/users/${user.id}/status`), { method: "PATCH", json: { status: "ACTIVE" } }),
    t.unblocked,
    close,
  );
  const reason = statusBlockReason(actor, user);

  return (
    <Card title={t.statusTitle}>
      {user.status === "DELETED" ? (
        <p className="text-sm text-muted-foreground">{t.deletedNote}</p>
      ) : reason ? (
        <p className="text-sm text-muted-foreground">{t.protected[reason]}</p>
      ) : user.status === "ACTIVE" ? (
        <Button variant="destructive" onClick={() => setDialog("block")}>
          <BanIcon />
          {t.block}
        </Button>
      ) : (
        <Button variant="outline" onClick={() => setDialog("unblock")}>
          <UnlockIcon />
          {t.unblock}
        </Button>
      )}
      <BlockDialog userId={user.id} open={dialog === "block"} onClose={close} />
      <ConfirmDialog
        open={dialog === "unblock"}
        title={t.unblockTitle}
        text={t.unblockText}
        confirmLabel={t.unblock}
        pending={unblock.isPending}
        onConfirm={() => unblock.mutate(undefined)}
        onClose={close}
      />
    </Card>
  );
}

function BlockDialog({ userId, open, onClose }: { userId: string; open: boolean; onClose: () => void }) {
  const { dict } = useI18n();
  const t = dict.admin.users;
  const id = useId();
  const [reason, setReason] = useState("");
  const [days, setDays] = useState<BlockDays>(7);
  const [problem, setProblem] = useState<"reasonRequired" | "reasonTooLong" | null>(null);
  const close = () => {
    setReason("");
    setDays(7);
    setProblem(null);
    onClose();
  };
  const block = useUserMutation(
    userId,
    (body: object) => request<AdminUser>(backendUrl(`/admin/users/${userId}/status`), { method: "PATCH", json: body }),
    t.blocked,
    close,
  );

  return (
    <ConfirmDialog
      open={open}
      title={t.blockTitle}
      text={t.blockText}
      confirmLabel={t.block}
      destructive
      pending={block.isPending}
      onClose={close}
      onConfirm={() => {
        const payload = blockPayload(reason, days);
        if (!payload.ok) return setProblem(payload.problem);
        setProblem(null);
        block.mutate(payload.body);
      }}
    >
      <div className="grid gap-4">
        <div className="grid gap-2">
          <Label htmlFor={`${id}-reason`}>{t.reason}</Label>
          <textarea
            id={`${id}-reason`}
            rows={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            aria-invalid={problem ? true : undefined}
            aria-describedby={problem ? `${id}-problem` : undefined}
            className={textareaClass}
          />
          {problem && (
            <p id={`${id}-problem`} role="alert" className="text-sm text-destructive">
              {t[problem]}
            </p>
          )}
        </div>
        <div className="grid gap-2">
          <Label htmlFor={`${id}-days`}>{t.duration}</Label>
          <select
            id={`${id}-days`}
            className={selectClass}
            value={days ?? ""}
            onChange={(e) => setDays(e.target.value ? (Number(e.target.value) as BlockDays) : null)}
          >
            {BLOCK_DAYS.map((d) => (
              <option key={d ?? "forever"} value={d ?? ""}>
                {d === null ? t.forever : t.days.replace("{count}", String(d))}
              </option>
            ))}
          </select>
        </div>
      </div>
    </ConfirmDialog>
  );
}

function RolesCard({ user, actor }: { user: AdminUser; actor: Actor }) {
  const { dict } = useI18n();
  const t = dict.admin.users;
  const [dialog, setDialog] = useState<"grant" | "revoke" | null>(null);
  const close = () => setDialog(null);
  const actions = roleActions(actor, user);
  const grant = useUserMutation(
    user.id,
    () => request<AdminUser>(backendUrl(`/admin/users/${user.id}/roles`), { method: "POST", json: { role: "ADMIN" } }),
    t.roleGranted,
    close,
  );
  const revoke = useUserMutation(
    user.id,
    () => request<AdminUser>(backendUrl(`/admin/users/${user.id}/roles/ADMIN`), { method: "DELETE" }),
    t.roleRevoked,
    close,
  );
  if (!actions.grant && !actions.revoke) return null;

  return (
    <Card title={t.rolesTitle} text={t.rolesText}>
      {actions.grant && (
        <Button variant="outline" onClick={() => setDialog("grant")}>
          <ShieldCheckIcon />
          {t.grantAdmin}
        </Button>
      )}
      {actions.revoke && (
        <Button variant="outline" onClick={() => setDialog("revoke")}>
          <ShieldOffIcon />
          {t.revokeAdmin}
        </Button>
      )}
      <ConfirmDialog
        open={dialog === "grant"}
        title={t.grantTitle}
        text={t.grantText}
        confirmLabel={t.grantAdmin}
        pending={grant.isPending}
        onConfirm={() => grant.mutate(undefined)}
        onClose={close}
      />
      <ConfirmDialog
        open={dialog === "revoke"}
        title={t.revokeTitle}
        text={t.revokeText}
        confirmLabel={t.revokeAdmin}
        destructive
        pending={revoke.isPending}
        onConfirm={() => revoke.mutate(undefined)}
        onClose={close}
      />
    </Card>
  );
}

/** Audit jurnali (faqat super admin: backend `/admin/audit-logs` ni boshqalarga 403 qaytaradi). */
function History({ userId }: { userId: string }) {
  const { locale, dict } = useI18n();
  const t = dict.admin.users;
  const logs = useQuery({
    queryKey: ["admin", "audit", userId],
    queryFn: () =>
      request<Page<AuditLog>>(backendUrl(`/admin/audit-logs?${new URLSearchParams({ entity_type: "user", entity_id: userId, limit: "50" })}`)),
  });
  // Kim bajarganini ism bilan ko'rsatish: har bir admin bir marta so'raladi (kesh profil sahifasi bilan umumiy).
  const names = useUserNames((logs.data?.items ?? []).map((l) => l.actor_id));
  const actorName = (id: string | null) => (id ? (names(id) ?? "…") : t.system);

  return (
    <Card title={t.historyTitle} text={t.historyText}>
      {logs.isError ? (
        <LoadError onRetry={() => void logs.refetch()} />
      ) : !logs.data ? (
        <Skeleton className="h-24 rounded-2xl" />
      ) : logs.data.items.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t.historyEmpty}</p>
      ) : (
        <ol className="divide-y">
          {logs.data.items.map((log) => {
            const data = log.data as { reason?: unknown; role?: unknown; blocked_until?: unknown };
            return (
              <li key={log.id} className="flex flex-col gap-1 py-3 text-sm sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <p className="font-medium">
                    {dict.admin.audit.actions[log.action] ?? log.action}
                    {typeof data.role === "string" && (
                      <Pill tone="info" className="ml-2">
                        {dict.admin.users.roles[data.role as Role] ?? data.role}
                      </Pill>
                    )}
                  </p>
                  {typeof data.reason === "string" && data.reason && <p className="mt-0.5 text-muted-foreground">«{data.reason}»</p>}
                  {log.action === "user.block" && (
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {t.fields.blockedUntil}: {typeof data.blocked_until === "string" ? formatDate(data.blocked_until, locale) : t.forever}
                    </p>
                  )}
                  <p className="mt-0.5 text-xs text-muted-foreground">{t.byAdmin.replace("{name}", actorName(log.actor_id))}</p>
                </div>
                <time dateTime={log.created_at} className="shrink-0 text-xs text-muted-foreground">
                  {formatDateTime(log.created_at, locale)}
                </time>
              </li>
            );
          })}
        </ol>
      )}
    </Card>
  );
}

/** TZ 16.2 "Shikoyatlar tarixi": shu foydalanuvchi yozgan xabarlarga tushgan shikoyatlar. */
function ReportsHistory({ userId }: { userId: string }) {
  const { dict } = useI18n();
  const t = dict.admin.reports;
  const reports = useQuery({
    queryKey: ["admin", "user-reports", userId],
    queryFn: () => request<Page<MessageReport>>(backendUrl(`/admin/message-reports?${new URLSearchParams({ sender_id: userId, limit: "50" })}`)),
  });
  return (
    <Card title={t.history} text={t.historyText}>
      {reports.isError ? (
        <LoadError onRetry={() => void reports.refetch()} />
      ) : !reports.data ? (
        <Skeleton className="h-24 rounded-2xl" />
      ) : reports.data.items.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t.historyEmpty}</p>
      ) : (
        <ReportItems reports={reports.data.items} />
      )}
    </Card>
  );
}
