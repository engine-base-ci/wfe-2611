"use client";
// 日の小窓の一覧の読み（K-1679）：開いた時に、その日が期限のものを 50 件ずつ読む。閉じたら覚えない（開くたびに今の一覧）
import { useInfiniteQuery } from "@tanstack/react-query";
import { OWN, dayKey, pagedState, readDay, readMore, type CalendarQuery, type PagedState } from "./calendar-read";

export interface DayTickets {
  list: PagedState;
  reload: () => void;
  more: () => void;
}

export function useDayTickets(q: CalendarQuery, day: string): DayTickets {
  const r = useInfiniteQuery({
    queryKey: dayKey(q, day),
    queryFn: ({ pageParam }) => readDay(q, day, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next,
    ...OWN,
    staleTime: 0,
    gcTime: 0,
  });
  return { list: pagedState(r), reload: () => void r.refetch(), more: () => readMore(r) };
}
