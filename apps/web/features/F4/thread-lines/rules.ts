// 段 5 の更新の行の文の規則（K-574）。上から最初に当たった規則が文を作る（並びが意味を持つ）。
//   字は下絵 v2（f4v2-detail-thread）の言い回し「…しました」「…に変えました」。値の字は書く側が書いた字のまま（show で切る）。
import { show, type ChangeEntry, type ChangeRule } from "./change-text";

/** 真偽として読む（true／"true"・false／"false"）。それ以外は null */
function boolOf(v: unknown): boolean | null {
  if (v === true || v === "true") return true;
  if (v === false || v === "false") return false;
  return null;
}
const isText = (v: unknown): v is string => typeof v === "string" && v !== "" && boolOf(v) === null;
const isEmpty = (v: unknown): boolean => v === null || v === undefined || v === "";
const noteText = (c: ChangeEntry): string | null =>
  typeof c.note === "string" && c.note.trim() !== "" ? c.note : null;
const specName = (v: string): string => `確認項目『${show(v)}』`;
const isSpec = (c: ChangeEntry): boolean => c.field === "test_spec";

/** 固定の欄の鍵 → 画面の名前 */
const FIXED_FIELDS: Readonly<Record<string, string>> = {
  assignee: "担当者",
  due_on: "期限",
  start_on: "開始日",
  priority: "優先度",
  estimate_minutes: "予定時間",
  parent: "親",
  scope: "グループ",
  title: "題名",
  kind: "種別",
  milestone: "マイルストーン",
};
const FIELD_PREFIX = "field:";
const COMPANY_FIELD = "追加項目";
const RESTORE_BODY = /^版\s*(\d+)\s*に戻した$/;
const DIGITS = /^\d+$/;
/** 複製で作った行の note（K-1465）「〈元〉 を複製して作った」 */
const CLONED_FROM = /^(.+?)\s*を複製して作った$/;

/** リンクの種類（note）→ 足したときの文（K-1466） */
const LINK_ADDED: Readonly<Record<string, (to: string) => string>> = {
  derived_from: (to) => `派生元を ${to} にしました`,
  derived_to: (to) => `${to} の派生元になりました`,
};
const changed = (name: string, c: ChangeEntry): string => `${name}を ${show(c.from)} → ${show(c.to)} に変えました`;

export const STAGE5_RULES: readonly ChangeRule[] = [
  {
    id: "spec-add",
    match: (c) => isSpec(c) && isEmpty(c.from) && isText(c.to),
    text: (c) => `確認項目を足しました：${show(c.to)}`,
  },
  {
    id: "spec-check",
    match: (c) => isSpec(c) && boolOf(c.from) === false && boolOf(c.to) === true,
    text: (c) => {
      const n = noteText(c);
      return n === null ? "確認項目にチェックを付けました" : `${specName(n)}にチェックを付けました`;
    },
  },
  {
    id: "spec-uncheck",
    match: (c) => isSpec(c) && boolOf(c.from) === true && boolOf(c.to) === false,
    text: (c) => {
      const n = noteText(c);
      return n === null ? "確認項目のチェックを外しました" : `${specName(n)}のチェックを外しました`;
    },
  },
  {
    id: "spec-edit",
    match: (c) => isSpec(c) && isText(c.from) && isText(c.to),
    text: (c) => `${specName(c.to as string)}を直しました`,
  },
  {
    id: "spec-remove",
    match: (c) => isSpec(c) && isText(c.from) && isEmpty(c.to),
    text: (c) => `${specName(c.from as string)}を外しました`,
  },
  {
    id: "body",
    match: (c) => c.field === "body",
    text: (c) => {
      const m = typeof c.note === "string" ? RESTORE_BODY.exec(c.note.trim()) : null;
      return m ? `本文を版 ${m[1]} に戻しました` : "本文を直しました";
    },
  },
  {
    id: "item-restore",
    match: (c) => c.field === "item_restore",
    text: (c) => {
      const from = typeof c.from === "number" ? String(c.from) : c.from;
      return typeof from === "string" && DIGITS.test(from) ? `項目を版 ${from} の形に戻しました` : "項目を戻しました";
    },
  },
  {
    id: "company-field",
    match: (c) => c.field.startsWith(FIELD_PREFIX),
    text: (c, ctx) => changed(ctx.fieldName(c.field.slice(FIELD_PREFIX.length)) ?? COMPANY_FIELD, c),
  },
  {
    id: "fixed-field",
    match: (c) => Object.hasOwn(FIXED_FIELDS, c.field),
    text: (c) => changed(FIXED_FIELDS[c.field] as string, c),
  },
  // K-1468：K-1463〜K-1466 が足した欄（欄の鍵は上の規則と重ならない）
  {
    id: "created",
    match: (c) => c.field === "created",
    text: (c) => {
      const m = typeof c.note === "string" ? CLONED_FROM.exec(c.note.trim()) : null;
      return m ? `${show(m[1])} を複製して作りました` : "チケットを作りました";
    },
  },
  {
    id: "deleted",
    match: (c) => c.field === "deleted" && boolOf(c.to) !== null,
    text: (c) => (boolOf(c.to) ? "チケットを削除しました" : "チケットを元に戻しました"),
  },
  {
    id: "link-add",
    match: (c) => c.field === "link" && isEmpty(c.from) && !isEmpty(c.to),
    text: (c) => {
      const add = LINK_ADDED[noteText(c) ?? ""];
      return add ? add(show(c.to)) : `${show(c.to)} とリンクしました`;
    },
  },
  {
    id: "link-remove",
    match: (c) => c.field === "link" && !isEmpty(c.from) && isEmpty(c.to),
    text: (c) => `${show(c.from)} とのリンクを外しました`,
  },
  {
    id: "guest-share-add",
    match: (c) => c.field === "guest_share" && isEmpty(c.from) && !isEmpty(c.to),
    text: (c) => `ゲストの「${show(c.to)}」に見せました`,
  },
  {
    id: "guest-share-remove",
    match: (c) => c.field === "guest_share" && !isEmpty(c.from) && isEmpty(c.to),
    text: (c) => `ゲストの「${show(c.from)}」に見せるのをやめました`,
  },
  {
    id: "delegated",
    match: (c) => c.field === "delegated_to_clone" && boolOf(c.to) !== null,
    text: (c) => (boolOf(c.to) ? "AI に任せる印を付けました" : "AI に任せる印を外しました"),
  },
  {
    id: "no-spec-reason",
    match: (c) => c.field === "no_spec_reason",
    text: (c) => (isEmpty(c.to) ? "仕様を書かない訳を消しました" : `仕様を書かない訳を「${show(c.to)}」にしました`),
  },
];
