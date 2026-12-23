/** Nishondagi matn (99 dan ko'pi "99+"). Tugma nomi ham shu matnni ishlatadi — ko'rinadigan raqam nom ichida bo'lsin. */
export function badgeText(count: number): string {
  return count > 99 ? "99+" : String(count);
}

/** Belgi yonidagi nom: "Xabarlar: 3" (0 bo'lsa faqat nom). Ekran o'quvchi ham, ovozli boshqaruv ham shuni ishlatadi. */
export function withCount(label: string, count: number): string {
  return count > 0 ? `${label}: ${badgeText(count)}` : label;
}

/** Belgi ustidagi qizil raqam (0 bo'lsa ko'rinmaydi). */
export function CountBadge({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span
      aria-hidden
      className="absolute -top-0.5 -right-0.5 flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-rose-600 px-1 text-[0.65rem] font-bold leading-none text-white ring-2 ring-white"
    >
      {badgeText(count)}
    </span>
  );
}
