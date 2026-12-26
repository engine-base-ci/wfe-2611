"use client";
// 日の小窓の本番の入れ物（K-1679）：開いている間だけ載り、その日の一覧を読んで DayDialog に渡す。
//   期限を動かす editor の状態は画面（calendar-view.tsx）が持つ。つかんで落とした行（extra）は、読み終わる前でも editor を出せるように足す
import type { Route } from "next";
import { useRouter } from "next/navigation";
import type { ListItem } from "@/features/F4/ticket-list/use-ticket-list";
import type { CalendarQuery } from "./calendar-read";
import { jstToday } from "../due/due-dates";
import { dayCreateOff, dayCreatePath } from "./day-create";
import { DayDialog, type DayItem } from "./day-dialog";
import { dayTitle } from "./month";
import { useDayTickets } from "./use-day-tickets";
import type { MoveDue } from "./use-move-due";

export interface DayPanelProps {
  query: CalendarQuery;
  /** YYYY-MM-DD */
  day: string;
  /** つかんでこの日へ落とした・この日からつかんだ行（読んだ一覧に在ればそちらを出す） */
  extra: ListItem | null;
  toItem: (r: ListItem) => DayItem;
  move: MoveDue;
  onClose: () => void;
  onMoveOpen: (r: ListItem) => void;
  /** 項目を窓で開く（無ければ href で移る） */
  onOpen?: ((r: ListItem) => void) | undefined;
}

export function DayPanel({ query, day, extra, toItem, move, onClose, onMoveOpen, onOpen }: DayPanelProps) {
  const { list, reload, more } = useDayTickets(query, day);
  const router = useRouter();
  const read = list.state === "ok" ? list.rows : [];
  const add =
    extra && (extra.due_on === null || extra.due_on === day) && !read.some((r) => r.id === extra.id) ? [extra] : [];
  const rows: readonly ListItem[] = [...read, ...add];
  const pick = (number: string, then: (r: ListItem) => void) => {
    const r = rows.find((x) => x.number === number);
    if (r) then(r);
  };
  const d = move.draft;
  return (
    <DayDialog
      open
      onOpenChange={(o) => (o ? undefined : onClose())}
      title={dayTitle(day)}
      items={rows.map(toItem)}
      loading={list.state === "loading"}
      {...(list.state === "error" ? { failed: { code: list.code, onRetry: reload } } : {})}
      {...(list.state === "ok" && (list.more || list.moreError)
        ? { more: { loading: list.loadingMore, error: list.moreError, onMore: more } }
        : {})}
      {...(onOpen ? { onOpenItem: (number: string) => pick(number, onOpen) } : {})}
      {...(d
        ? {
            moving: {
              number: d.number,
              to: d.to,
              reason: d.reason,
              reasonError: d.reasonError ?? null,
              toError: d.toError ?? null,
              notice: d.notice ?? null,
              busy: move.busy,
              submitDisabled: move.submitDisabled,
            },
          }
        : {})}
      create={{
        off: dayCreateOff(day, jstToday(new Date())),
        onCreate: (t) => router.push(dayCreatePath(window.location.href, day, t) as Route),
      }}
      acts={{
        onMoveOpen: (number) => pick(number, onMoveOpen),
        onTo: move.setTo,
        onReason: move.setReason,
        onSubmit: move.submit,
        onCancel: move.cancel,
      }}
    />
  );
}
