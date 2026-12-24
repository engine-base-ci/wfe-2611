// 詳細の題名・種別・グループ・マイルストーンの断りの振り分け（K-1458・置き場はここ 1 つ）。use-prop-save.ts の reject に渡す。
//   use-field-save.ts の sort は status と code だけで 404 を "gone" にするので使わない（題名の欄の 422・渡しの名前・マイルストーンの 404 を読めない）。
//   文は正本（errors の CATALOG）から引く。403 の文は use-field-save.ts の FORBIDDEN_TEXT。マイルストーンの 404 だけは画面の文 MILESTONE_GONE
import { errorText } from "@/components/k/error-of";
import type { CallErr } from "@/lib/api/call";
import { FORBIDDEN_TEXT, type SaveResult } from "./use-field-save";

export type RejectWhat = "title" | "kind" | "scope" | "milestone";

/** 選んだマイルストーンが無い・消された（404 E-PAGE-001・K-1492）ときの知らせ */
export const MILESTONE_GONE = "マイルストーンを選び直してください";

const NOT_FOUND = "E-PAGE-001";
const HANDOVER_WAITING = "E-HND-004";
const DOWN = "E-PAGE-003";

const textOf = (code: string): string => errorText(code).entry.message;

/** 409 E-HND-004 の文の {名前} に、口の明細の名前（返事を待っている相手）を入れる */
function waitingText(r: CallErr): string {
  const detail = r.body["detail"];
  const name = detail && typeof detail === "object" ? (detail as Record<string, unknown>)["名前"] : undefined;
  return (r.message ?? textOf(HANDOVER_WAITING)).replace("{名前}", String(name ?? ""));
}

/** 口の断り → 画面の扱い（表は K-1458.md の「断りの振り分け」） */
export function rejectOf(r: CallErr, what: RejectWhat): SaveResult {
  if (r.status === 403) return { kind: "toast", text: FORBIDDEN_TEXT, revert: true };
  const titleNote = r.fields["title"];
  if (what === "title" && r.status === 422 && titleNote) return { kind: "field", text: titleNote };
  if (what === "milestone" && r.status === 404) return { kind: "toast", text: MILESTONE_GONE, revert: true };
  const choice = what === "kind" || what === "scope";
  if (choice && r.status === 404 && r.code === NOT_FOUND)
    return { kind: "toast", text: textOf(NOT_FOUND), revert: true };
  if (choice && r.status === 409 && r.code === HANDOVER_WAITING)
    return { kind: "toast", text: waitingText(r), revert: true };
  return { kind: "toast", text: textOf(DOWN), revert: true };
}
