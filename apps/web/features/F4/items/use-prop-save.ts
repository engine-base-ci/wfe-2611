"use client";
// 詳細の属性の行で優先度・開始日を 1 つずつ送る道具（K-1455）。更新の口 updateTicket（K-564）に 1 つの組を 1 回だけ送る。
//   送っている間は次を送らない（送っている印は描き直しを待たずに立てる＝二度押しで口は 1 回）。200 なら詳細を 1 回読み直す。
//   断りの振り分けは追加項目と同じ（use-field-save.ts の sort・写さない）。その前に番号で分ける物：
//     優先度のマスタで決まる断り 404 E-PAGE-001（段が消された）・409 E-CONF-041（理由の必須にされた）・409 E-CONF-042（理由を書けない段）は
//     欄が無いので、知らせにその番号の正本の文を出して元の値に戻す（K-1424・answer=7089daddfb52 の F1）。
//     開始日の 422 E-VAL-028（期限より後）は欄の下にその番号の正本の文（口の details の字は使わない）
//   K-1458：題名・種別・グループ・マイルストーンも同じ道具で送る。断りは呼び手が reject（items/prop-reject.ts の rejectOf）で振り分ける（渡さなければ上の振り分け）
//   K-1501：グループを子・孫も一緒に移す組 { scope_id, with_children }。403 E-TKT-005（直せない子・孫がある）は reject より先に
//     その番号の正本の文を知らせて元の値に戻す（rejectOf は 403 を全部 FORBIDDEN_TEXT にするため）
import { useCallback, useRef, useState } from "react";
import { errorText } from "@/components/k/error-of";
import { call, type CallErr } from "@/lib/api/call";
import type { TicketUpdateInput } from "@kaname/contracts";
import { sort, type SaveResult } from "./use-field-save";

/** 優先度の組か開始日の組か、題名・種別・グループ・マイルストーンの 1 つ（K-1458。ほかの欄は今の道具が送る） */
export type PropBody =
  | Pick<TicketUpdateInput, "priority" | "priority_reason">
  | Pick<TicketUpdateInput, "start_on" | "expected_start_on">
  | Pick<TicketUpdateInput, "title">
  | Pick<TicketUpdateInput, "kind_id">
  | Pick<TicketUpdateInput, "scope_id">
  | Pick<TicketUpdateInput, "scope_id" | "with_children">
  | Pick<TicketUpdateInput, "milestone_id">;

/** 欄が無いので知らせで出す優先度の断り */
const PRIORITY_REFUSALS = new Set(["E-PAGE-001", "E-CONF-041", "E-CONF-042"]);
const START_AFTER_DUE = "E-VAL-028";
const DOWN = "E-PAGE-003";
const CHILDREN_FORBIDDEN = "E-TKT-005";

const textOf = (code: string): string => errorText(code).entry.message;

function sortProp(body: PropBody, r: { status: number; code: string }): SaveResult {
  if ("priority" in body && PRIORITY_REFUSALS.has(r.code)) return { kind: "toast", text: textOf(r.code), revert: true };
  if ("start_on" in body && r.status === 422 && r.code === START_AFTER_DUE)
    return { kind: "field", text: textOf(START_AFTER_DUE) };
  return sort(r);
}

export function usePropSave(
  ticketId: string,
  reload: () => Promise<void>,
  /** 断りを振り分ける関数（K-1458・渡さなければ優先度・開始日の振り分け） */
  reject?: (r: CallErr) => SaveResult,
): { save: (body: PropBody) => Promise<SaveResult>; busy: boolean } {
  const sending = useRef(false);
  const [busy, setBusy] = useState(false);
  const save = useCallback(
    async (body: PropBody): Promise<SaveResult> => {
      if (sending.current) return { kind: "busy" };
      sending.current = true;
      setBusy(true);
      try {
        const r = await call("updateTicket", { params: { id: ticketId }, body, screenId: "tickets" });
        if (!r.ok && r.status === 403 && r.code === CHILDREN_FORBIDDEN)
          return { kind: "toast", text: textOf(CHILDREN_FORBIDDEN), revert: true };
        if (!r.ok) return reject ? reject(r) : sortProp(body, r);
        await reload();
        return { kind: "ok" };
      } catch {
        return { kind: "toast", text: textOf(DOWN), revert: false };
      } finally {
        sending.current = false;
        setBusy(false);
      }
    },
    [ticketId, reload, reject],
  );
  return { save, busy };
}
