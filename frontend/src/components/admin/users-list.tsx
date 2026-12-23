"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { SearchIcon } from "lucide-react";
import Link from "next/link";
import { useId } from "react";
import { AdminPageHeader, EmptyRow, LoadError, Pager, RoleBadges, UserStatusBadge, useUrlParams } from "@/components/admin/admin-ui";
import { selectClass } from "@/components/host/form-steps";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useI18n } from "@/i18n/dictionary-provider";
import { localePath } from "@/i18n/paths";
import { backendUrl, request } from "@/lib/api/browser";
import { listQuery, normalizeUserQuery, oneOf, pageParam, ROLES, USER_STATUSES, type AdminUser, type Page } from "@/lib/admin";
import { formatDate } from "@/lib/dates";
import { formatUzPhone } from "@/lib/phone";
import { cn } from "@/lib/utils";

/** TZ 16.2: foydalanuvchilar ro'yxati — qidiruv (ism, telefon), holat va rol bo'yicha filtr. */
export function UsersList() {
  const { locale, dict } = useI18n();
  const t = dict.admin.users;
  const id = useId();
  const url = useUrlParams();
  const q = url.get("q") ?? "";
  const status = oneOf(USER_STATUSES, url.get("status"));
  const role = oneOf(ROLES, url.get("role"));
  const page = pageParam(url.get("page"));
  const query = listQuery({ q, status, role }, page);

  const users = useQuery({
    queryKey: ["admin", "users", query],
    queryFn: () => request<Page<AdminUser>>(backendUrl(`/admin/users?${query}`)),
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <AdminPageHeader title={t.title} />
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <form
          role="search"
          className="flex min-w-60 flex-1 gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const value = new FormData(e.currentTarget).get("q");
            url.set({ q: normalizeUserQuery(typeof value === "string" ? value : "") || undefined });
          }}
        >
          <label htmlFor={`${id}-q`} className="sr-only">{t.search}</label>
          {/* key: URL'dagi qiymat o'zgarsa (orqaga tugmasi), maydon ham yangilanadi. */}
          <Input key={q} id={`${id}-q`} name="q" defaultValue={q} placeholder={t.search} className="h-11 rounded-xl bg-white" />
          <Button type="submit" size="lg" className="rounded-xl" aria-label={t.searchButton}>
            <SearchIcon />
            <span className="max-sm:sr-only">{t.searchButton}</span>
          </Button>
        </form>
        <div className="flex gap-3">
          <label className="sr-only" htmlFor={`${id}-status`}>{t.status}</label>
          <select id={`${id}-status`} className={cn(selectClass, "w-auto min-w-40")} value={status ?? ""} onChange={(e) => url.set({ status: e.target.value || undefined })}>
            <option value="">{t.anyStatus}</option>
            {USER_STATUSES.map((s) => (
              <option key={s} value={s}>{t.statuses[s]}</option>
            ))}
          </select>
          <label className="sr-only" htmlFor={`${id}-role`}>{t.role}</label>
          <select id={`${id}-role`} className={cn(selectClass, "w-auto min-w-36")} value={role ?? ""} onChange={(e) => url.set({ role: e.target.value || undefined })}>
            <option value="">{t.anyRole}</option>
            {ROLES.map((r) => (
              <option key={r} value={r}>{t.roles[r]}</option>
            ))}
          </select>
        </div>
      </div>

      {users.isError && !users.data ? (
        <LoadError onRetry={() => void users.refetch()} />
      ) : !users.data ? (
        <Skeleton className="h-80 rounded-2xl" />
      ) : users.data.items.length === 0 ? (
        <EmptyRow />
      ) : (
        <>
          <div className={users.isPlaceholderData ? "opacity-60 transition-opacity" : undefined}>
            <div className="overflow-x-auto rounded-2xl border bg-white shadow-sm">
              <table className="w-full min-w-[44rem] text-left text-sm">
                <thead className="border-b bg-slate-50 text-xs text-muted-foreground">
                  <tr>
                    <th scope="col" className="px-4 py-3 font-medium">{t.columns.name}</th>
                    <th scope="col" className="px-4 py-3 font-medium">{t.columns.phone}</th>
                    <th scope="col" className="px-4 py-3 font-medium">{t.columns.roles}</th>
                    <th scope="col" className="px-4 py-3 font-medium">{t.columns.status}</th>
                    <th scope="col" className="px-4 py-3 font-medium">{t.columns.created}</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {users.data.items.map((user) => (
                    <tr key={user.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-medium">
                        <Link href={localePath(locale, `/admin/users/${user.id}`)} className="hover:text-primary hover:underline">
                          {user.first_name} {user.last_name}
                        </Link>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap tabular-nums">{formatUzPhone(user.phone)}</td>
                      <td className="px-4 py-3"><RoleBadges roles={user.roles} /></td>
                      <td className="px-4 py-3">
                        <UserStatusBadge status={user.status} />
                        {user.status === "BLOCKED" && user.blocked_until && (
                          <span className="mt-1 block text-xs text-muted-foreground">
                            {t.until.replace("{date}", formatDate(user.blocked_until, locale))}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-muted-foreground">{formatDate(user.created_at, locale)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <Pager total={users.data.total} page={page} onPage={(p) => url.set({ page: String(p) })} />
        </>
      )}
    </>
  );
}
