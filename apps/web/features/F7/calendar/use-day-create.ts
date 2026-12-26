// 日の小窓の「この日が期限のチケットを作る」のつなぎ（K-1961）：押せない訳と、作る面へ移る動きを 1 つにして部品に渡す。
//   部品（.tsx）は道を動かさない決まり（K-460）なので、道を動かすのはこの読み手だけ。口は呼ばない
"use client";
import type { Route } from "next";
import { useRouter } from "next/navigation";
import { jstToday } from "../due/due-dates";
import { dayCreateOff, dayCreatePath } from "./day-create";

export interface DayCreate {
  off: string | undefined;
  onCreate: (title: string) => void;
}

export function useDayCreate(day: string): DayCreate {
  const router = useRouter();
  return {
    off: dayCreateOff(day, jstToday(new Date())),
    onCreate: (t) => router.push(dayCreatePath(window.location.href, day, t) as Route),
  };
}
