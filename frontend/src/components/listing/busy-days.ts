import { addDays } from "@/lib/dates";

type Range = { start_date: string; end_date: string };

/** Backend band oraliqlarini ("22–24 dekabr") kunlar to'plamiga aylantiradi — kalendar va hisob uchun. */
export function busyDaySet(ranges: Range[]): Set<string> {
  const days = new Set<string>();
  for (const r of ranges) {
    for (let d = r.start_date; d <= r.end_date; d = addDays(d, 1)) days.add(d);
  }
  return days;
}

/** Tanlangan oraliqda (ikkala chet ham kiradi) birorta band kun bormi? */
export function rangeHasBusyDay(busy: Set<string>, start: string, end: string): boolean {
  for (let d = start; d <= end; d = addDays(d, 1)) if (busy.has(d)) return true;
  return false;
}
