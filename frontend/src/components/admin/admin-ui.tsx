"use client";

import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useI18n } from "@/i18n/dictionary-provider";
import { ADMIN_PAGE_SIZE, pageCount, type Role, type UserStatus } from "@/lib/admin";
import { cn } from "@/lib/utils";

/**
 * Ro'yxat filtrlari URL'da (`?status=BLOCKED&page=2`): sahifani yangilash, "orqaga" tugmasi va havolani
 * boshqa adminga yuborish ishlaydi. `replace` — har bir filtr bosilishi brauzer tarixini to'ldirmasin.
 */
export function useUrlParams() {
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const set = useCallback(
    (patch: Record<string, string | undefined>) => {
      const next = new URLSearchParams(params.toString());
      for (const [key, value] of Object.entries(patch)) {
        if (value) next.set(key, value);
        else next.delete(key);
      }
      // Filtr o'zgarsa — birinchi sahifaga (aks holda 5-sahifada bo'sh natija ko'rinishi mumkin).
      if (!("page" in patch)) next.delete("page");
      const query = next.toString();
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    },
    [params, pathname, router],
  );
  return { get: (key: string) => params.get(key), set };
}

export function AdminPageHeader({ title, text, children }: { title: string; text?: string; children?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-extrabold sm:text-3xl">{title}</h1>
        {text && <p className="mt-1 text-sm text-muted-foreground">{text}</p>}
      </div>
      {children}
    </div>
  );
}

export function LoadError({ onRetry }: { onRetry: () => void }) {
  const { dict } = useI18n();
  return (
    <div role="alert" className="flex flex-col items-center gap-3 rounded-2xl border bg-white p-8 text-center text-sm">
      <p className="text-muted-foreground">{dict.admin.loadError}</p>
      <Button variant="outline" size="sm" onClick={onRetry}>
        {dict.admin.retry}
      </Button>
    </div>
  );
}

export function EmptyRow({ children }: { children?: ReactNode }) {
  const { dict } = useI18n();
  return <p className="rounded-2xl border border-dashed bg-white p-8 text-center text-sm text-muted-foreground">{children ?? dict.admin.empty}</p>;
}

/** "21–40 / jami 57" va oldingi/keyingi tugmalari. Sahifa raqami URL'da. */
export function Pager({ total, page, onPage }: { total: number; page: number; onPage: (page: number) => void }) {
  const { dict } = useI18n();
  const pages = pageCount(total);
  if (total <= ADMIN_PAGE_SIZE && page === 1) return null;
  const from = Math.min(total, (page - 1) * ADMIN_PAGE_SIZE + 1);
  const to = Math.min(total, page * ADMIN_PAGE_SIZE);
  return (
    <div className="mt-4 flex items-center justify-between gap-3 text-sm text-muted-foreground">
      <span>
        {dict.admin.pager.range.replace("{from}", String(from)).replace("{to}", String(to)).replace("{total}", String(total))}
      </span>
      <div className="flex gap-2">
        <Button variant="outline" size="icon-sm" aria-label={dict.admin.pager.prev} disabled={page <= 1} onClick={() => onPage(page - 1)}>
          <ChevronLeftIcon />
        </Button>
        <Button variant="outline" size="icon-sm" aria-label={dict.admin.pager.next} disabled={page >= pages} onClick={() => onPage(page + 1)}>
          <ChevronRightIcon />
        </Button>
      </div>
    </div>
  );
}

const PILL = "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 whitespace-nowrap";

export const TONE = {
  ok: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  wait: "bg-amber-50 text-amber-700 ring-amber-200",
  problem: "bg-rose-50 text-rose-700 ring-rose-200",
  closed: "bg-slate-100 text-slate-600 ring-slate-200",
  info: "bg-blue-50 text-blue-700 ring-blue-200",
} as const;

export function Pill({ tone, children, className }: { tone: keyof typeof TONE; children: ReactNode; className?: string }) {
  return <span className={cn(PILL, TONE[tone], className)}>{children}</span>;
}

const STATUS_TONE: Record<UserStatus, keyof typeof TONE> = { ACTIVE: "ok", BLOCKED: "problem", DELETED: "closed" };

export function UserStatusBadge({ status }: { status: UserStatus }) {
  const { dict } = useI18n();
  return <Pill tone={STATUS_TONE[status]}>{dict.admin.users.statuses[status]}</Pill>;
}

export function RoleBadges({ roles }: { roles: readonly Role[] }) {
  const { dict } = useI18n();
  return (
    <span className="flex flex-wrap gap-1">
      {roles.map((role) => (
        <Pill key={role} tone={role === "ADMIN" || role === "SUPER_ADMIN" ? "info" : "closed"}>
          {dict.admin.users.roles[role]}
        </Pill>
      ))}
    </span>
  );
}

/** Qaytarib bo'lmaydigan yoki muhim amal oldidan tasdiq so'rash. */
export function ConfirmDialog({
  open,
  title,
  text,
  confirmLabel,
  destructive,
  pending,
  onConfirm,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  text: string;
  confirmLabel: string;
  destructive?: boolean;
  pending?: boolean;
  onConfirm: () => void;
  onClose: () => void;
  children?: ReactNode;
}) {
  const { dict } = useI18n();
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{text}</DialogDescription>
        </DialogHeader>
        {children}
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            {dict.admin.cancel}
          </Button>
          <Button variant={destructive ? "destructive" : "default"} disabled={pending} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
