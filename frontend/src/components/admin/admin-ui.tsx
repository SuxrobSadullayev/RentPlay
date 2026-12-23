"use client";

import { useMutation, useQueries, useQueryClient, type QueryKey } from "@tanstack/react-query";
import { ChevronLeftIcon, ChevronRightIcon, XIcon } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useId, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { textareaClass } from "@/components/host/form-steps";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { useI18n } from "@/i18n/dictionary-provider";
import { localePath } from "@/i18n/paths";
import { useErrorMessage } from "@/i18n/use-error-message";
import { backendUrl, request } from "@/lib/api/browser";
import { ADMIN_PAGE_SIZE, pageCount, REASON_LIMITS, reasonProblem, type AdminUser, type ReasonKind, type Role, type UserStatus } from "@/lib/admin";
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

/**
 * Admin amali: muvaffaqiyatda xabar, bog'liq ro'yxatlar/dashboard eskirgan deb belgilanadi (qayta yuklanadi).
 * Xatoda — backend xabari foydalanuvchi tilida (masalan, holat o'zgargan bo'lsa LISTING_STATUS_CONFLICT).
 */
export function useAdminMutation<V, R>({
  fn,
  success,
  invalidate,
  onSuccess,
}: {
  fn: (vars: V) => Promise<R>;
  success: string | ((vars: V) => string);
  invalidate: QueryKey[];
  onSuccess?: (result: R, vars: V) => void;
}) {
  const queryClient = useQueryClient();
  const errorMessage = useErrorMessage();
  return useMutation({
    mutationFn: fn,
    onSuccess: (result, vars) => {
      onSuccess?.(result, vars);
      for (const queryKey of [...invalidate, ["admin", "dashboard"]]) void queryClient.invalidateQueries({ queryKey });
      toast.success(typeof success === "function" ? success(vars) : success);
    },
    onError: (error) => toast.error(errorMessage(error)),
  });
}

type ReasonDialogProps = {
  open: boolean;
  kind: ReasonKind;
  title: string;
  text: string;
  label: string;
  confirmLabel: string;
  destructive?: boolean;
  pending?: boolean;
  onConfirm: (reason: string) => void;
  onClose: () => void;
};

/**
 * Sabab yoki izoh so'raydigan oyna. Chegaralar backend sxemasi bilan bir xil (`REASON_LIMITS`).
 * Forma oyna ichida: oyna yopilganda (bekor qilinsa ham, amal bajarilsa ham) matn o'zi tozalanadi.
 */
export function ReasonDialog({ open, onClose, ...props }: ReasonDialogProps) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent>{open && <ReasonForm {...props} onClose={onClose} />}</DialogContent>
    </Dialog>
  );
}

function ReasonForm({ kind, title, text, label, confirmLabel, destructive, pending, onConfirm, onClose }: Omit<ReasonDialogProps, "open">) {
  const { dict } = useI18n();
  const id = useId();
  const [value, setValue] = useState("");
  const [problem, setProblem] = useState<"short" | "long" | null>(null);
  const limits = REASON_LIMITS[kind];
  return (
    <>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{text}</DialogDescription>
      </DialogHeader>
      <div className="grid gap-2">
        <Label htmlFor={id}>{label}</Label>
        <textarea
          id={id}
          rows={3}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          aria-invalid={problem ? true : undefined}
          aria-describedby={problem ? `${id}-problem` : undefined}
          className={textareaClass}
        />
        {problem && (
          <p id={`${id}-problem`} role="alert" className="text-sm text-destructive">
            {problem === "short"
              ? dict.admin.reasonShort.replace("{min}", String(limits.min))
              : dict.admin.reasonLong.replace("{max}", String(limits.max))}
          </p>
        )}
      </div>
      <DialogFooter>
        <Button variant="ghost" onClick={onClose}>
          {dict.admin.cancel}
        </Button>
        <Button
          variant={destructive ? "destructive" : "default"}
          disabled={pending}
          onClick={() => {
            const found = reasonProblem(value, kind);
            setProblem(found);
            if (!found) onConfirm(value.trim());
          }}
        >
          {confirmLabel}
        </Button>
      </DialogFooter>
    </>
  );
}

/** Pill ko'rinishidagi filtr (bitta tanlov). Ko'p variant bo'lsa telefonda gorizontal suriladi. */
export function FilterTabs<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="-mx-4 flex gap-1 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={value === option.value}
          onClick={() => onChange(option.value)}
          className={cn(
            "shrink-0 rounded-full border px-3 py-1.5 text-sm font-medium transition",
            value === option.value ? "border-primary bg-primary text-primary-foreground" : "bg-white text-muted-foreground hover:text-foreground",
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export const adminUserKey = (id: string) => ["admin", "user", id] as const;

/** ID'lar bo'yicha ismlar (shikoyatlar, tarix). Har bir foydalanuvchi bir marta so'raladi, kesh profil sahifasi bilan umumiy. */
export function useUserNames(ids: readonly (string | null | undefined)[]): (id: string | null | undefined) => string | null {
  const unique = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  const results = useQueries({
    queries: unique.map((id) => ({
      queryKey: adminUserKey(id),
      queryFn: () => request<AdminUser>(backendUrl(`/admin/users/${id}`)),
      staleTime: 5 * 60_000,
    })),
  });
  return (id) => {
    if (!id) return null;
    const user = results[unique.indexOf(id)]?.data;
    return user ? `${user.first_name} ${user.last_name}` : null;
  };
}

/** URL'dagi ID filtri (egasi, foydalanuvchi, e'lon, bron) — nomi va olib tashlash tugmasi. */
export function FilterChip({ label, clearLabel, onClear }: { label: string; clearLabel: string; onClear: () => void }) {
  return (
    <p className="flex items-center gap-2 text-sm">
      <span className="rounded-full bg-accent px-3 py-1 font-medium text-primary">{label}</span>
      <Button variant="ghost" size="sm" onClick={onClear}>
        <XIcon />
        {clearLabel}
      </Button>
    </p>
  );
}

/** Ism + familiya bosh harfi (backend `PublicUserOut`), admin profiliga havola bilan. */
export function PersonLink({ user }: { user: { id: string; first_name: string; last_name_initial: string } }) {
  const { locale } = useI18n();
  return (
    <Link href={localePath(locale, `/admin/users/${user.id}`)} className="font-medium hover:text-primary hover:underline">
      {user.first_name} {user.last_name_initial}
    </Link>
  );
}

/** Admin sahifalaridagi oq karta: sarlavha, ixtiyoriy izoh, mazmun. */
export function AdminCard({ title, text, className, children }: { title?: string; text?: string; className?: string; children: ReactNode }) {
  return (
    <section className={cn("rounded-3xl border bg-white p-5 shadow-sm sm:p-6", className)}>
      {title && <h2 className="text-lg font-bold">{title}</h2>}
      {text && <p className="mt-1 text-sm text-muted-foreground">{text}</p>}
      <div className={title || text ? "mt-4" : undefined}>{children}</div>
    </section>
  );
}

/** "Nom — qiymat" ro'yxati, sukut bo'yicha ikki ustun (profil, e'lon, bron, to'lov); `single` — tor ustun uchun. */
export function Fields({ rows, single }: { rows: [string, ReactNode][]; single?: boolean }) {
  return (
    <dl className={cn("grid gap-x-6 gap-y-3 text-sm", !single && "sm:grid-cols-2")}>
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="mt-0.5 font-medium break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
