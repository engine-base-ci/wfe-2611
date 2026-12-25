// チケットの一覧の口（K-92）の問い合わせの確かめと、次の分の鍵（keyset のカーソル）。DB に触らない純粋な関数だけ。
//   問い合わせ：view（mine／all・既定 mine）・q（100 文字まで）・scope_id（uuid）・limit（1〜100・既定 50）・cursor（この口が出した鍵）。
//   絞り込みの欄は欄ごとの表（FILTERS・K-472・K-473・K-1494・K-1429）：kind_id・stage_id・assignee_id・kind_ids・assignee_ids（uuid をコンマで 8 個まで・K-1449）・milestone_id（K-1494）・done・日付の範囲 4 欄・overdue・fire・parent・due・delegated・approving・priority（K-1429）・
//   ids（チケットの id をコンマで 100 個まで・K-1592：ガントが絞り込みの外の親を読む）。
//   cf（会社の追加項目の絞り込み）・cf_fields（行に付ける追加項目の値）は custom-fields.ts（K-1596）。
//   tree（true で木の並び・K-1675）と gantt（true でガントの行・K-1678）は値だけ確かめる欄。木と木の続きの鍵は tree.ts、ガントの行は gantt.ts。
//     gantt=true のときは並びが決まっているので、sort と tree は値の形だけ確かめて使わない
//   days_from（日ごとの読み・K-1679）は days.ts。続きの鍵とは一緒に使えない（409・E-LST-001）。
//   並びの表（SORTS）と見せる欄（FIELD_KEYS）の値の確かめもここ（sort・fields は where に足さない欄）。K-474 は数の札を足す。
//   表に無い欄（LIST_FIELDS のうち FILTERS に無い物＝NOT_YET）は「まだ使えない」で 422・E-VAL-018（黙って無視しない・D-128.152）。sort の列名の形は入口（op.ts）が先に確かめる
//   確かめる順：①まだの欄（422・E-VAL-018）→ ②形の誤り（422・VALIDATION_ERROR）→ ③q の長さ（422・E-VAL-017）→ ④鍵の中身（409・E-LST-001）
import { isUuid } from "@kaname/contracts";
import { cfFieldsFilter, cfFilter } from "./custom-fields.js";
import { decodeTreeCursor, type TreeCursor } from "./tree.js";
import { daysCond } from "./days.js";

export const LIST_LIMIT_DEFAULT = 50;
export const LIST_LIMIT_MAX = 100;
export const Q_MAX = 100;
const CURSOR_MAX = 200; // 入口の鍵の形（op.ts の KEY_CURSOR_OPS・base64url の 1〜200 字）と同じ

export type View = "mine" | "all";
export const SORT_KEYS = ["due_on", "due_on_desc", "start_on", "updated_at", "created_at"] as const;
export type SortKey = (typeof SORT_KEYS)[number];
/** 並びの表の 1 行。expr は並びの主の値の式（tickets は t・固定の字だけで、問い合わせの字は入れない）。
 *  date は日の無いものが最後になる（infinity）近い順、stamp は新しい順。tieUpdated は主の値が同じとき更新の新しい順を挟むか（updated_at が主なら挟まない）。最後は id */
export interface SortDef {
  expr: string;
  dir: "asc" | "desc";
  kind: "date" | "stamp";
  tieUpdated: boolean;
}
export const SORTS: Readonly<Record<SortKey, SortDef>> = {
  due_on: { expr: "coalesce(t.due_on, 'infinity'::date)", dir: "asc", kind: "date", tieUpdated: true },
  // 期限の新しい順（K-1592・ガントが上限を超えたとき完了を新しい期限から埋める）。日の無いものは最後（-infinity）
  due_on_desc: { expr: "coalesce(t.due_on, '-infinity'::date)", dir: "desc", kind: "date", tieUpdated: true },
  start_on: { expr: "coalesce(t.start_on, 'infinity'::date)", dir: "asc", kind: "date", tieUpdated: true },
  updated_at: { expr: "t.updated_at", dir: "desc", kind: "stamp", tieUpdated: false },
  created_at: { expr: "t.created_at", dir: "desc", kind: "stamp", tieUpdated: true },
};
/** 並びを付けないときの並び（view ごと・K-92 のまま）：mine は期限の近い順、all は更新の新しい順 */
export const DEFAULT_SORT: Readonly<Record<View, SortKey>> = { mine: "due_on", all: "updated_at" };
/** 見せる欄（fields）で足せる 1 件の鍵の名前（空白なし・小文字のまま受ける） */
export const FIELD_KEYS = ["start_on", "priority", "estimate_minutes", "actual_minutes", "scope"] as const;
export type FieldKey = (typeof FIELD_KEYS)[number];
/** 次の分の鍵：[view, sort, …並びの値, id]。並びの値は date の並びが [日付か infinity（due_on_desc は -infinity）, 更新]・updated_at が [更新]・created_at が [作成, 更新] */
export interface Cursor {
  view: View;
  sort: SortKey;
  vals: readonly string[];
  id: string;
}
/** 欄の値の確かめ（parse）と、where に足す 1 つの条件（sql）。tickets の別名は t。add は値を params に積んで $n を返す。where に使わない欄は sql が null */
export interface FilterDef {
  name: string;
  parse(raw: string): { ok: true; value: unknown } | { ok: false; message: string };
  sql(value: unknown, add: (v: unknown) => string): string | null;
}
export interface ListQuery {
  view: View;
  /** 題名の部分一致の LIKE の形（全角半角・大文字小文字をそろえ、% _ \ を逃がした物）。絞らないときは null */
  titleLike: string | null;
  /** 番号の照合の形（題名の形に加え、ハイフンの種類を - にそろえた物）。絞らないときは null */
  number: string | null;
  scopeId: string | null;
  limit: number;
  cursor: Cursor | null;
  /** 付いている（空でない）絞り込みの欄と値（表の順） */
  filters: readonly { def: FilterDef; value: unknown }[];
  /** 並び（付けなければ view の既定） */
  sort: SortKey;
  /** 1 件の鍵に足す欄（付けなければ空） */
  fields: readonly FieldKey[];
  /** 木の並びで返す（tree=true・K-1675。gantt=true も真）。続きの鍵は cursor でなく treeCursor に入る */
  tree: boolean;
  /** ガントの行で返す（gantt=true・K-1678）。sort は使わない */
  gantt: boolean;
  treeCursor: TreeCursor | null;
  /** 日ごとの読み（days_from を付けた・K-1679） */
  byDay: boolean;
}
export interface Issue {
  field: string;
  message: string;
}
export type Parsed =
  | { ok: true; value: ListQuery }
  | { ok: false; code: "VALIDATION_ERROR" | "E-VAL-017" | "E-VAL-018"; details: Issue[] }
  | { ok: false; code: "E-LST-001"; details: [] };

const uuidFilter = (name: string, column: string): FilterDef => ({
  name,
  parse: (raw) => (isUuid(raw) ? { ok: true, value: raw } : { ok: false, message: "uuid" }),
  sql: (value, add) => `t.${column} = ${add(value)}::uuid`,
});
/** 1 つの欄に並べてよい uuid の数（送る量の守り・K-1449） */
export const UUID_LIST_MAX = 8;
/** uuid をコンマで並べた欄（K-1449・D-128.196）。欄の中は どれか（OR）。届いた要素の数で 8 個までを数え（重なりで抜けない）、
 *  大文字小文字の違いと重なりは小文字にして 1 つにまとめる。無い id は 422 にせず何にも当たらない */
const uuidListFilter = (name: string, column: string): FilterDef => ({
  name,
  parse: (raw) => {
    const items = raw.split(",");
    if (items.length > UUID_LIST_MAX) return { ok: false, message: `uuid を ${UUID_LIST_MAX} 個まで` };
    if (!items.every((v) => isUuid(v))) return { ok: false, message: "uuid" };
    return { ok: true, value: [...new Set(items.map((v) => v.toLowerCase()))] };
  },
  sql: (value, add) => `t.${column} = any(${add(value)}::uuid[])`,
});
/** ids に並べてよいチケットの id の数（1 回で読む親の数・limit の上限と同じ・K-1592） */
export const IDS_MAX = 100;
/** チケットの id をコンマで並べた欄（K-1592）：要素は正式な uuid・届いた要素の数で 100 個までを数え、大文字小文字の違いと重なりは 1 つにまとめる。
 *  見える物だけ（一覧の口の行の守りのまま）。無い id・見えない id・別の会社の id は 422 にせず何にも当たらない（在るかを答えない） */
const idsFilter: FilterDef = {
  name: "ids",
  parse: (raw) => {
    const items = raw.split(",");
    if (items.length > IDS_MAX) return { ok: false, message: `uuid を ${IDS_MAX} 個まで` };
    if (!items.every((v) => isUuid(v))) return { ok: false, message: "uuid" };
    return { ok: true, value: [...new Set(items.map((v) => v.toLowerCase()))] };
  },
  sql: (value, add) => `t.id = any(${add(value)}::uuid[])`,
};
const parseBool: FilterDef["parse"] = (raw) =>
  raw === "true" || raw === "false" ? { ok: true, value: raw === "true" } : { ok: false, message: "true か false" };
/** true は条件そのもの、false はその否定（条件が null でも否定が拾う：not coalesce） */
const boolFilter = (name: string, cond: string): FilterDef => ({
  name,
  parse: parseBool,
  sql: (value) => (value ? cond : `not coalesce(${cond}, false)`),
});
const DATE_FORM = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/;
const DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
/** 暦に実在する YYYY-MM-DD（年 0001〜9999・契約の format: date と同じ決まり） */
export function isCalendarDate(s: string): boolean {
  const m = DATE_FORM.exec(s);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])] as [number, number, number];
  if (y < 1 || mo < 1 || mo > 12 || d < 1) return false;
  return d <= (mo === 2 && isLeap(y) ? 29 : DAYS[mo - 1]!);
}
const parseDate: FilterDef["parse"] = (raw) =>
  isCalendarDate(raw) ? { ok: true, value: raw } : { ok: false, message: "YYYY-MM-DD（暦にある日）" };
/** 期限・開始日の範囲の 1 欄（両端を含む・日の無いチケットは null との比べで偽になり出ない） */
const dateFilter = (name: string, column: string, op: ">=" | "<="): FilterDef => ({
  name,
  parse: parseDate,
  sql: (value, add) => `t.${column} ${op} ${add(value)}::date`,
});
/** 段と種別を文の頭で 1 回だけ読む CTE（K-1673）。段・種別の表の行の守りは 1 行ごとに関数を呼ぶので、チケットごとに表を引き直さない。
 *  段の条件（DONE_STAGE・IS_FIRE）はこの stage_rows を読むので、使う文は必ず頭にこの CTE を置く（with recursive の中・後ろにコンマ） */
export const LOOKUP_CTES = `stage_rows as materialized (select id, name, key, color_key from ticket_stages),
kind_rows as materialized (select id, name, color_key from ticket_kinds),`;
const DONE_STAGE = "exists (select 1 from stage_rows s where s.id = t.stage_id and s.key is not distinct from 'done')";
/** 炎（期限切れ）：期限が日本時間の今日（$2）より前で、段が完了でない。overdue と fire はここを読む（期限間近を足すのは F9 の後・ここだけ広げる） */
export const IS_FIRE =
  "(t.due_on is not null and t.due_on < $2::date and exists (select 1 from stage_rows s where s.id = t.stage_id and s.key is distinct from 'done'))";
/** 自分が AI に任せているもの（担当が自分で任せた旗）。K-474 の数 ai と同じ集まり */
export const DELEGATED_SQL = "(t.assignee_member_id = app.user_id() and t.delegated_to_clone)";
/** 自分が承認する決めていないもの（取り下げ・行を消したものは除く）。K-474 の数 approve と同じ集まり。
 *  承認の行は文の中で 1 回だけ読んで id の並びにする（チケットごとに引かない・K-1673）。チケットの無い承認（ticket_id が null）は必ず外す：
 *  混ざると、当たらない行の答えが false でなく null になる。文は t.tenant_id = app.tenant_id() の行だけを見る前提 */
export const APPROVING_SQL =
  "t.id = any(array(select a.ticket_id from approvals a where a.tenant_id = app.tenant_id() and a.ticket_id is not null and a.approver_member_id = app.user_id() and a.decision is null and a.withdrawn_at is null and a.deleted_at is null))";
/** 優先度の絞り込み（K-1429）：key（小文字・数字・-・40 字まで）をコンマで 8 つまで（契約の QUERY_RANGES の pattern と同じ） */
const PRIORITY_FORM = /^[a-z0-9-]{1,40}(?:,[a-z0-9-]{1,40}){0,7}$/;
/** 絞り込みの欄の表（where に使う欄と、sort・fields のように値だけ確かめる欄）。付けた欄は全部 AND */
export const FILTERS: readonly FilterDef[] = [
  uuidFilter("kind_id", "kind_id"),
  uuidFilter("stage_id", "stage_id"),
  uuidFilter("assignee_id", "assignee_member_id"),
  uuidListFilter("kind_ids", "kind_id"),
  uuidListFilter("assignee_ids", "assignee_member_id"),
  uuidFilter("milestone_id", "milestone_id"), // K-1494：マイルストーンは 1 つ（無い id は 0 件・在るかを確かめない）
  {
    name: "done",
    parse: parseBool,
    sql: (value) => (value ? DONE_STAGE : `not ${DONE_STAGE}`),
  },
  dateFilter("due_from", "due_on", ">="),
  dateFilter("due_to", "due_on", "<="),
  dateFilter("start_from", "start_on", ">="),
  dateFilter("start_to", "start_on", "<="),
  boolFilter("overdue", IS_FIRE),
  boolFilter("fire", IS_FIRE),
  {
    name: "parent",
    parse: (raw) =>
      raw === "none" || raw === "any" || isUuid(raw)
        ? { ok: true, value: raw }
        : { ok: false, message: "none・any・uuid" },
    sql: (value, add) => {
      if (value === "none") return "t.parent_ticket_id is null";
      if (value === "any") return "t.parent_ticket_id is not null";
      const id = add(value);
      return `t.parent_ticket_id = ${id}::uuid and app.ticket_visible(${id}::uuid)`; // 親が見えるときだけ子を出す（見えない親の存在を答えない）
    },
  },
  {
    name: "sort",
    parse: (raw) =>
      (SORT_KEYS as readonly string[]).includes(raw)
        ? { ok: true, value: raw as SortKey }
        : { ok: false, message: SORT_KEYS.join("・") },
    sql: () => null,
  },
  {
    name: "fields",
    parse: (raw) => {
      const parts = raw.split(",");
      return parts.every((p) => (FIELD_KEYS as readonly string[]).includes(p))
        ? { ok: true, value: FIELD_KEYS.filter((k) => parts.includes(k)) }
        : { ok: false, message: FIELD_KEYS.join("・") };
    },
    sql: () => null,
  },
  {
    name: "due",
    parse: (raw) => (raw === "none" ? { ok: true, value: raw } : { ok: false, message: "none" }),
    sql: () => "t.due_on is null",
  },
  boolFilter("delegated", DELEGATED_SQL),
  boolFilter("approving", APPROVING_SQL),
  {
    // K-1429：会社の優先度の key をコンマで 8 つまで・どれか（OR）。在るかは確かめない（無い key は何にも当たらず 0 件・段の在る無しを漏らさない）
    name: "priority",
    parse: (raw) =>
      PRIORITY_FORM.test(raw) ? { ok: true, value: raw.split(",") } : { ok: false, message: "key をコンマで 8 つまで" },
    sql: (value, add) => `t.priority = any(${add(value)}::text[])`,
  },
  idsFilter,
  { name: "days_from", parse: parseDate, sql: (value, add) => daysCond(add(value)) }, // K-1679：日ごとの読み（days.ts）
  cfFilter,
  cfFieldsFilter,
  { name: "tree", parse: parseBool, sql: () => null }, // K-1675：木の並びで返す（false と空は付けないのと同じ）
  { name: "gantt", parse: parseBool, sql: () => null }, // K-1678：ガントの行で返す（false と空は付けないのと同じ）
];
/** 契約が 12 欄として持つ絞り込みの名前（done は入れない） */
export const LIST_FIELDS = [
  "kind_id",
  "stage_id",
  "assignee_id",
  "due_from",
  "due_to",
  "start_from",
  "start_to",
  "overdue",
  "fire",
  "parent",
  "fields",
  "sort",
] as const;
/** まだ使えない欄（LIST_FIELDS のうち表に無い物）。付けて呼ばれたら 422・E-VAL-018。表に行を足すと縮む */
export const NOT_YET: ReadonlySet<string> = new Set(
  LIST_FIELDS.filter((name) => !FILTERS.some((f) => f.name === name)),
);
const KNOWN = new Set(["view", "q", "scope_id", "limit", "cursor", ...FILTERS.map((f) => f.name)]);
const CURSOR_FORM = /^[A-Za-z0-9_-]+$/;
const STAMP = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,6})?(?:Z|[+-](\d{2})(?::(\d{2}))?)$/;
const HYPHENS = /[‐‑‒–—―ー−－]/g;

/** 表記ゆらぎ：全角半角（NFKC）・前後の空白・大文字小文字をそろえる（題名の側も SQL で同じ形にして比べる） */
export function normalizeQ(s: string): string {
  return s.normalize("NFKC").trim().toLowerCase();
}
/** LIKE の特別な文字（% _ \）を文字として探すように逃がす（escape '\'） */
export function escapeLike(s: string): string {
  return s.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}
/** 番号の照合の形：ハイフンの種類（‐ ー − など）を - にそろえる。題名には当てない（「サーバー」の ー を変えない） */
export function normalizeNumber(s: string): string {
  return s.replace(HYPHENS, "-");
}

export function encodeCursor(c: Cursor): string {
  return Buffer.from(JSON.stringify([c.view, c.sort, ...c.vals, c.id]), "utf8").toString("base64url");
}
/** 鍵の並びの値の種類（並びの表から）：主の値（date か stamp）と、同じ値のときの更新の時刻 */
const cursorParts = (def: SortDef): readonly ("date" | "stamp")[] => [
  def.kind,
  ...(def.tieUpdated ? (["stamp"] as const) : []),
];
/** 中身を読む。壊れた物・形の違う物・別の view や別の sort の鍵・古い形（sort の無い鍵）は null（形が base64url の 1〜200 字かは入口と parseListQuery が先に見る・読めない鍵は 409・E-LST-001） */
export function decodeCursor(s: string, view: View, sort: SortKey): Cursor | null {
  let arr: unknown;
  try {
    arr = JSON.parse(Buffer.from(s, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  if (!Array.isArray(arr) || !arr.every((x) => typeof x === "string")) return null;
  const v = arr as string[];
  const parts = cursorParts(SORTS[sort]);
  if (v.length !== parts.length + 3 || v[0] !== view || v[1] !== sort) return null;
  const vals = v.slice(2, -1);
  const id = v[v.length - 1]!;
  if (!isUuid(id) || !parts.every((kind, i) => (kind === "date" ? isDateKey(vals[i]!) : isStamp(vals[i]!))))
    return null;
  return { view, sort, vals, id };
}
const isDateKey = (s: string) => s === "infinity" || s === "-infinity" || isCalendarDate(s);
/** 実在する時刻（暦・時分秒・時差の範囲まで見る。DB に渡して落ちる形を通さない） */
function isStamp(s: string): boolean {
  const m = STAMP.exec(s);
  if (!m) return false;
  const [h, mi, se, oh, om] = [m[2], m[3], m[4], m[5], m[6]].map((x) => Number(x ?? 0));
  return (
    isCalendarDate(m[1]!) &&
    h! <= 23 &&
    mi! <= 59 &&
    se! <= 59 &&
    oh! <= 15 &&
    om! <= 59 &&
    !Number.isNaN(Date.parse(s))
  );
}

/** 問い合わせを確かめる。raw は届いたままの問い合わせ（空の値も含む） */
export function parseListQuery(raw: Record<string, string>): Parsed {
  const notYet = Object.keys(raw).filter((k) => NOT_YET.has(k));
  if (notYet.length)
    return { ok: false, code: "E-VAL-018", details: notYet.map((field) => ({ field, message: "まだ使えない" })) };
  const details: Issue[] = Object.keys(raw)
    .filter((k) => !KNOWN.has(k))
    .map((field) => ({ field, message: "受け付けない問い合わせ" }));
  const viewRaw = raw["view"] ?? "";
  const view: View | null = viewRaw === "" || viewRaw === "mine" ? "mine" : viewRaw === "all" ? "all" : null;
  if (!view) details.push({ field: "view", message: "mine か all" });
  const limitRaw = raw["limit"] ?? "";
  const limit = limitRaw === "" ? LIST_LIMIT_DEFAULT : /^[0-9]{1,4}$/.test(limitRaw) ? Number(limitRaw) : NaN;
  if (!Number.isInteger(limit) || limit < 1 || limit > LIST_LIMIT_MAX)
    details.push({ field: "limit", message: `1〜${LIST_LIMIT_MAX}` });
  const scopeRaw = raw["scope_id"] ?? "";
  if (scopeRaw !== "" && !isUuid(scopeRaw)) details.push({ field: "scope_id", message: "uuid" });
  const cursorRaw = raw["cursor"] ?? "";
  if (cursorRaw !== "" && (cursorRaw.length > CURSOR_MAX || !CURSOR_FORM.test(cursorRaw)))
    details.push({ field: "cursor", message: "不正" });
  const filters: { def: FilterDef; value: unknown }[] = [];
  for (const def of FILTERS) {
    const v = raw[def.name] ?? "";
    if (v === "") continue;
    const r = def.parse(v);
    if (r.ok) filters.push({ def, value: r.value });
    else details.push({ field: def.name, message: r.message });
  }
  if (details.length) return { ok: false, code: "VALIDATION_ERROR", details };
  const qRaw = raw["q"] ?? "";
  if ([...qRaw].length > Q_MAX)
    return { ok: false, code: "E-VAL-017", details: [{ field: "q", message: `${Q_MAX} 文字まで` }] };
  const sort = (filters.find((f) => f.def.name === "sort")?.value as SortKey | undefined) ?? DEFAULT_SORT[view!];
  const fields = (filters.find((f) => f.def.name === "fields")?.value as readonly FieldKey[] | undefined) ?? [];
  const isOn = (name: string): boolean => filters.some((f) => f.def.name === name && f.value === true);
  // 日ごとの読みは続きを持たない＝どの鍵も読めない。tree・gantt と一緒に付けたら日ごとの読みが勝つ（木と日ごとは同時に返せない）
  const byDay = filters.some((f) => f.def.name === "days_from");
  const gantt = !byDay && isOn("gantt");
  const tree = !byDay && (gantt || isOn("tree"));
  const cursor = cursorRaw === "" || tree || byDay ? null : decodeCursor(cursorRaw, view!, sort);
  const treeCursor = cursorRaw === "" || !tree ? null : decodeTreeCursor(cursorRaw, view!, gantt ? "gantt" : sort);
  if (cursorRaw !== "" && !cursor && !treeCursor) return { ok: false, code: "E-LST-001", details: [] };
  const q = normalizeQ(qRaw);
  return {
    ok: true,
    value: {
      view: view!,
      titleLike: q ? `%${escapeLike(q)}%` : null,
      number: q ? normalizeNumber(q) : null,
      scopeId: scopeRaw || null,
      limit,
      cursor,
      filters,
      sort,
      fields,
      tree,
      gantt,
      treeCursor,
      byDay,
    },
  };
}
