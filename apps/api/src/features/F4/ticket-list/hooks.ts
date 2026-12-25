// チケットの一覧の口（K-92）：listTickets。読むだけ（口の中で書かない）。
//   見える範囲は行の守り（tickets_read）の上で読み、口でも消したもの（deleted_at）と他の人の下書きを外す（2 重・D-128.158）。
//   mine：担当者が自分（AI に任せているものも）か、自分が承認する（決めていない）もの（D-128.11・D-128.161）。all：見えるもの全部。
//   並び（sort・K-473）：付けなければ mine は期限の近い順（無いものは最後）→ 更新の新しい順 → id、all は更新の新しい順 → id。start_on は開始日、created_at は作った新しい順。
//     due_on_desc（K-1592）は期限の新しい順（無いものは最後）→ 更新の新しい順 → id。ガントが上限に届かない分を完了で新しい期限から埋める読みが使う。
//   並びの表 SORTS（query.ts）から order by と続きの条件を組む。次の分は keyset（読んでいる間に動いても重ならない・鍵は [view, sort, …並びの値, id]）。
//   印は期限切れだけ（D-128.159）：日本時間の今日より前の期限で、段が完了でないもの。総数は返さない（D-144.3）。
//   数の札（K-474）：mine の 1 回目（cursor なし）だけ、答えの meta.counts（overdue・today・assigned・ai・approve）を同じ 1 文の中で数える（数だけの口は作らない・D-128.111）。
//   数は自分に関わるものの全体（完了は数えない）で、q・scope_id・絞り込み・並び・limit では変わらない。「渡されたもの」は数えない（D-148.13）。
//   絞り込み（K-472・K-473）：欄ごとの表 FILTERS（query.ts）が where の条件と値を足す。全部 AND・値は $9 から。
//   見せる欄（fields・K-473）：付けた欄だけ select と 1 件の鍵に足す（FIELDS）。
//   scope（チケットを置いたグループ { id, name, code }・K-560）は fields に関わらずいつも付ける（fields=scope は付けても同じ鍵 1 つ）。
//     自分に見えるグループだけ名前と頭文字を出し、担当・承認だけで見えるチケットの見えないグループは null（K-473 の守りのまま）。
//   追加項目（K-1596・custom-fields.ts）：cf は選ぶ型の追加項目の絞り込み（無い・消した・選ぶ型でない項目、その項目に無い選択肢は 422 にせず何にも当たらない）。
//     cf_fields は行に custom = { "<項目の id>": 値 } を付ける（付けなければ custom の鍵は無い）。
//   木の並び（tree=true・K-1675・tree.ts）：1 本目（bonesSql）で、絞り込みに合う行の id・親・並びの値だけを全部と、絞り込みの外の親を読んで木を作り、
//     2 本目（一覧の文に頁の行の ids を渡した物）で頁の行の中身を読む。行に tree、meta に tree（件数）が付く。件数の上限は無い。
//     1 本目と 2 本目の間に消えた行は、その頁に出ない（件数は 1 本目の数）。
//   ガントの行（gantt=true・K-1678・gantt.ts）：木の並びと同じ 2 本で読む。1 本目は、絞り込みに合う期限のある行と、そこから上の親（期限の無い親・絞り込みの外の親）だけ。
//     並びは完了でない行が期限の早い順に先・完了が期限の新しい順に後ろ（sort は見ない）。行に span（棒の範囲）、meta に period（期間）が足される。
//   日ごとの読み（days_from・K-1679・days.ts）は、同じ where の行を日ごとに先の 2 件だけにし、日ごとの件数を meta.days に付ける（続きの鍵は無い）。
//   select は 1 本（tree=true と gantt=true は 2 本・関門 C2・withTenant の接続 1 本）。ログに題名と q を出さない
import type pg from "pg";
import { withTenant } from "@kaname/db/context";
import { KanameError } from "@kaname/errors";
import type { Hook, HookArgs, HookReply } from "../../../contract/deps.js";
import { todayJst } from "../create-ticket/input.js";
import { customSelect } from "./custom-fields.js";
import { dayCounts, DAYS_ROWS_MAX, perDay } from "./days.js";
import {
  APPROVING_SQL,
  DELEGATED_SQL,
  encodeCursor,
  FILTERS,
  IS_FIRE,
  LOOKUP_CTES,
  parseListQuery,
  SORTS,
  type Cursor,
  type FieldKey,
  type ListQuery,
  type SortDef,
} from "./query.js";
import { buildGantt, type GanttBone } from "./gantt.js";
import { buildTree, CONTEXT_UP_MAX, encodeTreeCursor, pageOf, type Tree, type TreeRow } from "./tree.js";

interface ListRow {
  id: string;
  number: string;
  title: string;
  kind_id: string;
  kind_name: string;
  kind_color_key: string | null;
  stage_id: string;
  stage_name: string;
  stage_key: string | null;
  stage_color_key: string | null;
  assignee_id: string | null;
  assignee_name: string | null;
  delegated_to_clone: boolean;
  due_on: string | null;
  /** 並びの主の値の文字（date の並びは日付か infinity・stamp の並びは時刻）。次の分の鍵に入れる */
  sort_key: string;
  overdue: boolean;
  updated_at: Date;
  updated_key: string;
  parent_ticket_id: string | null;
  depth: number;
  /** チケットを置いたグループ（K-560・いつも付く。見えないグループは null） */
  scope: { id: string; name: string; code: string | null; color_key: string | null } | null;
  /** 追加項目の値（cf_fields を付けたときだけ選ぶ・値が 1 つも無ければ null・K-1596） */
  custom?: Record<string, unknown> | null;
  /** その期限の日の件数（日ごとの読みだけ・K-1679） */
  day_count?: number;
  /** 見せる欄（fields）で足した列（f_<名前>）。数の札（c_<名前>）は counts を取る文だけ（::int なので整数） */
  [extra: `f_${string}`]: unknown;
  c_overdue?: number;
  c_today?: number;
  c_assigned?: number;
  c_ai?: number;
  c_approve?: number;
}
type Counts = { overdue: number; today: number; assigned: number; ai: number; approve: number };

// $1 mine か・$2 今日（日本時間）・$3 題名の LIKE・$4 番号・$5 グループ・$6 鍵の並びの値（jsonb の配列）・$7 鍵の id・$8 読む件数（limit + 1）
// 並び：既定の mine は索引 tickets_list_mine_idx（tenant_id, coalesce(due_on, infinity), updated_at desc, id）、all は tickets_list_all_idx と同じ式にする
//   （式が索引と違うと索引で並べられず、毎回会社のチケットを全部並べ直す）。due_on_desc は索引 tickets_list_due_desc_idx
//   （tenant_id, coalesce(due_on, -infinity) desc, updated_at desc, id・K-1592）と同じ式。start_on・created_at の並びは索引が無い（会社のチケット全部を並べ直す）。
//   並びの式・続きの条件は SORTS の固定の字だけで組む（問い合わせの字を SQL に入れない）。続きの条件は並びと同じ式で比べる
const BASE_PARAMS = 8;
const cursorVal = (i: number) => `($6::jsonb ->> ${i})`;
const orderBy = (d: SortDef, p: "t" | "p") =>
  `${p === "t" ? d.expr : "p.sort_key"} ${d.dir}${d.tieUpdated ? `, ${p}.updated_at desc` : ""}, ${p}.id asc`;
/** この並びで鍵より後ろの行だけ（主の値 → 同じなら更新の新しい順 → id） */
function afterCursor(d: SortDef): string {
  const op = d.dir === "asc" ? ">" : "<";
  const v0 = `${cursorVal(0)}::${d.kind === "date" ? "date" : "timestamptz"}`;
  const idAfter = "t.id > $7::uuid";
  if (!d.tieUpdated) return `(${d.expr} ${op} ${v0} or (${d.expr} = ${v0} and ${idAfter}))`;
  const v1 = `${cursorVal(1)}::timestamptz`;
  return `(${d.expr} ${op} ${v0} or (${d.expr} = ${v0} and (t.updated_at < ${v1} or (t.updated_at = ${v1} and ${idAfter}))))`;
}
/** チケットを置いたグループ { id, name, code, color_key }（K-560・いつも選ぶ。color_key はグループの色の鍵・無ければ null ← K-1621）。自分に見えるグループだけ（scopes の行の守りは会社の中の全員に読ませるので
 *  visible_scopes で絞る・見えなければ null・見える範囲は文の中で 1 回だけ引く K-1673）。code は頭文字 ticket_prefix（空文字・null はどちらも null） */
const SCOPE_EXPR =
  "(select jsonb_build_object('id', sc.id, 'name', sc.name, 'code', nullif(sc.ticket_prefix, ''), 'color_key', sc.color) from scopes sc where sc.id = t.scope_id and sc.id = any((select visible_scopes(app.user_id()))::uuid[]))";
/** 見せる欄の select の式（鍵の名前 → 式）。scope はいつも選ぶので、ここでは足さない（extraFields が外す） */
const FIELDS: Readonly<Record<FieldKey, string>> = {
  start_on: "t.start_on::text",
  priority: "t.priority",
  estimate_minutes: "t.estimate_minutes",
  actual_minutes: "t.actual_minutes",
  scope: SCOPE_EXPR,
};
/** fields のうち、いつも付ける scope を除いた物（同じ鍵を 2 つ選ばない） */
const extraFields = (fields: readonly FieldKey[]): FieldKey[] => fields.filter((k) => k !== "scope");

/** 自分に関わるもの（D-128.11・D-128.161）：担当者が自分か、自分が承認する決めていないもの。一覧（mine）と数の札が同じ物を使う（数だけ別に書かない） */
const MINE_SQL = `(t.assignee_member_id = app.user_id() or ${APPROVING_SQL})`;
/** 完了でない（K-472 の done=false と同じ・欄の表から読む） */
const NOT_DONE = FILTERS.find((f) => f.name === "done")!.sql(false, () => "")!;
/** 数の札の select（mine の 1 回目だけ一覧の文の CTE に入れる）。絞り込み・q・scope_id・cursor は入れない（札は絞り込みの入口） */
const COUNTS_CTE = `
cnt as (
  select (count(*) filter (where ${IS_FIRE}))::int as overdue,
         (count(*) filter (where t.due_on = $2::date))::int as today,
         (count(*) filter (where t.assignee_member_id = app.user_id()))::int as assigned,
         (count(*) filter (where ${DELEGATED_SQL}))::int as ai,
         (count(*) filter (where ${APPROVING_SQL}))::int as approve
    from tickets t
   where t.tenant_id = app.tenant_id()
     and t.deleted_at is null
     and app.ticket_draft_ok(t.draft_import_id, app.user_id())
     and ${MINE_SQL}
     and ${NOT_DONE}
),`;
const COUNT_COLS = `,\n       c.overdue as c_overdue, c.today as c_today, c.assigned as c_assigned, c.ai as c_ai, c.approve as c_approve`;
/** 数の札を付けるのは mine の 1 回目（cursor なし）だけ */
const withCounts = (q: ListQuery): boolean => q.view === "mine" && q.cursor === null;

/** 見える・消していない・ほかの人の下書きでない（行の守りの上の 2 重目） */
const aliveSql = (a: "t" | "x") => `${a}.tenant_id = app.tenant_id()
     and ${a}.deleted_at is null
     and app.ticket_draft_ok(${a}.draft_import_id, app.user_id())`;
/** 絞り込みに合う行（$1・$3〜$5）。一覧の文と木の 1 本目の文が同じ物を使う（別に書かない） */
const MATCH_SQL = `${aliveSql("t")}
     and (not $1::boolean or ${MINE_SQL})
     and ($3::text is null
          or lower(normalize(t.title, NFKC)) like $3::text escape '\\'
          or lower(t.number) = $4::text)
     and ($5::uuid is null or t.scope_id in (select id from scope_down))`;
/** 選んだグループと、その下のグループ（$5） */
const SCOPE_DOWN_CTE = `scope_down(id) as (
  select s.id from scopes s where $5::uuid is not null and s.id = $5::uuid
  union all
  select s.id from scopes s join scope_down d on s.parent_id = d.id
),`;

/** 絞り込みの欄の条件を where の最後（order by の前）に足す。conds は表が返した条件（値は $9 から）。counts のときは数の CTE を先頭に足し、
 *  数の行（常に 1 行）に一覧の行を left join する（一覧が 0 件でも数が返る） */
const sqlFor = (
  d: SortDef,
  fields: readonly FieldKey[],
  conds: readonly string[],
  counts: boolean,
  custom: string | null,
  byDay: boolean,
): string => {
  const fromWhere = `from tickets t
   where ${MATCH_SQL}
     and ($7::uuid is null or ${afterCursor(d)})${conds.map((c) => `\n     and (${c})`).join("")}`;
  return `
with recursive ${LOOKUP_CTES}
${SCOPE_DOWN_CTE}${counts ? COUNTS_CTE : ""}
page as (
  select t.id, t.number, t.title, t.kind_id, t.stage_id, t.assignee_member_id, t.delegated_to_clone, t.due_on,
         ${d.expr} as sort_key, t.updated_at, t.parent_ticket_id, ${SCOPE_EXPR} as scope${extraFields(fields)
           .map((k) => `,\n         ${FIELDS[k]} as f_${k}`)
           .join("")}${byDay ? ", t.day_count" : ""}
    ${byDay ? perDay(fromWhere, orderBy(d, "t")) : fromWhere}
   order by ${orderBy(d, "t")}
   limit $8
)
select p.id, p.number, p.title, k.id as kind_id, k.name as kind_name, k.color_key as kind_color_key, s.id as stage_id, s.name as stage_name, s.key as stage_key, s.color_key as stage_color_key,
       m.id as assignee_id, m.display_name as assignee_name, p.delegated_to_clone,
       p.due_on::text as due_on, ${d.kind === "date" ? "p.sort_key::text" : "to_json(p.sort_key) #>> '{}'"} as sort_key,
       (p.due_on is not null and p.due_on < $2::date and s.key is distinct from 'done') as overdue,
       p.updated_at, to_json(p.updated_at) #>> '{}' as updated_key, p.parent_ticket_id,
       (select count(*)::int from (
          with recursive up(id, parent_id, n) as (
            select p.id, p.parent_ticket_id, 1
            union all
            select x.id, x.parent_ticket_id, up.n + 1 from tickets x join up on x.id = up.parent_id where up.n < 5
          ) select 1 from up) a) as depth, p.scope${extraFields(fields)
            .map((k) => `,\n       p.f_${k}`)
            .join(
              "",
            )}${custom ? `,\n       ${custom} as custom` : ""}${byDay ? ", p.day_count" : ""}${counts ? COUNT_COLS : ""}
${
  counts
    ? `  from cnt c
  left join page p on true
  left join kind_rows k on k.id = p.kind_id
  left join stage_rows s on s.id = p.stage_id`
    : `  from page p
  join kind_rows k on k.id = p.kind_id
  join stage_rows s on s.id = p.stage_id`
}
  left join members m on m.id = p.assignee_member_id
 order by ${orderBy(d, "p")}`;
};

/** 並びの値を JS の数で読む式（tree.ts の Bone）：日付は 1970-01-01 からの日の数（日の無い物は null）、時刻は 100 万分の 1 秒（どちらも float8 で正確に持てる） */
const micros = (expr: string) => `(extract(epoch from ${expr}) * 1000000)::float8`;
const boneKeys = (d: SortDef) =>
  `${
    d.kind === "date"
      ? `case when isfinite(${d.expr}) then (${d.expr} - date '1970-01-01')::float8 end`
      : micros(d.expr)
  } as k0, ${d.tieUpdated ? micros("t.updated_at") : "0::float8"} as k1`;
/** ガントの並びの値（K-1678）：完了でない行は期限の日の数、完了の行はそれより必ず後ろで期限の新しい順（DB の date の日の数は 22 億まで）。期限の無い行は位置を持たない */
const GANTT_DONE_AT = "1e10::float8";
const GANTT_KEYS = `case when t.due_on is null then null
              when ${NOT_DONE} then (t.due_on - date '1970-01-01')::float8
              else ${GANTT_DONE_AT} - (t.due_on - date '1970-01-01')::float8 end as k0, ${micros("t.updated_at")} as k1`;
/** 木の 1 本目（$1〜$5 は一覧の文と同じ・欄の値は $6 から）。own：絞り込みに合う行（一覧の文と同じ条件）。
 *  up：答えに無い親を、見える物だけ CONTEXT_UP_MAX 段まで上へ（帯の欄・言葉・グループ・view は当てない＝画面が ids で読む形と同じ）。
 *  合う行に着いたら止める（その上は、その行から数え直す）。counts のときは木が空でも数の行が 1 行返る。
 *  gantt のとき（K-1678）は、期限のある合う行だけから上へたどる。期限の無い合う行は、その途中に在れば普通の親（context は偽）として出る */
const bonesSql = (keys: string, conds: readonly string[], counts: boolean, gantt: boolean): string => {
  const dates = (a: "t" | "x" | "b") =>
    !gantt
      ? ""
      : a === "b"
        ? ", b.start_on, b.due_on"
        : `, ${a}.start_on::text as start_on, ${a}.due_on::text as due_on`;
  const dated = (a: "o" | "w") => (gantt ? ` and ${a}.due_on is not null` : "");
  return `
with recursive ${LOOKUP_CTES}
${SCOPE_DOWN_CTE}${counts ? COUNTS_CTE : ""}
own as materialized (
  select t.id, t.parent_ticket_id as parent_id, ${keys}${dates("t")}
    from tickets t
   where $2::date is not null
     and ${MATCH_SQL}${conds.map((c) => `\n     and (${c})`).join("")}
),
missing as materialized (
  select distinct o.parent_id as id from own o
   where o.parent_id is not null${dated("o")} and not exists (select 1 from own w where w.id = o.parent_id${dated("w")})
),
up as (
  select x.id, x.parent_ticket_id as parent_id, 1 as n${dates("x")} from missing m join tickets x on x.id = m.id
   where ${aliveSql("x")}
  union
  select x.id, x.parent_ticket_id, up.n + 1${dates("x")} from up join tickets x on x.id = up.parent_id
   where up.n < ${CONTEXT_UP_MAX}
     and not exists (select 1 from own w where w.id = up.parent_id${dated("w")})
     and ${aliveSql("x")}
),
bones as (
  select b.id, b.parent_id, false as context, b.k0, b.k1${dates("b")} from own b${gantt ? " where b.due_on is not null" : ""}
  union all
  select distinct b.id, b.parent_id, ${gantt ? "not exists (select 1 from own w where w.id = b.id)" : "true"}, null::float8, 0::float8${dates("b")} from up b
)
select b.id, b.parent_id, b.context, b.k0, b.k1${dates("b")}${counts ? COUNT_COLS : ""}
  from ${counts ? "cnt c left join bones b on true" : "bones b"}`;
};

/** 付いている欄の値（無ければ undefined） */
const filterValue = (q: ListQuery, name: string): unknown => q.filters.find((f) => f.def.name === name)?.value;
/** 行に付ける追加項目の id（cf_fields・無ければ空） */
const customFieldsOf = (q: ListQuery): readonly string[] =>
  (filterValue(q, "cf_fields") as readonly string[] | undefined) ?? [];

/** 文と値。表の欄が積んだ値は $9 から（積む順＝番号の順） */
const build = (q: ListQuery, today: string): { text: string; values: unknown[] } => {
  const c: Cursor | null = q.cursor;
  const pushed: unknown[] = [];
  const add = (v: unknown): string => {
    pushed.push(v);
    return `$${BASE_PARAMS + pushed.length}`;
  };
  const conds = q.filters.map((f) => f.def.sql(f.value, add)).filter((x): x is string => x !== null);
  const show = customFieldsOf(q);
  const custom = show.length > 0 ? customSelect(add(show)) : null;
  return {
    text: sqlFor(SORTS[q.sort], q.fields, conds, withCounts(q), custom, q.byDay),
    values: [
      q.view === "mine",
      today,
      q.titleLike,
      q.number,
      q.scopeId,
      c ? JSON.stringify(c.vals) : null,
      c?.id ?? null,
      q.byDay ? DAYS_ROWS_MAX : q.limit + 1,
      ...pushed,
    ],
  };
};

/** 木の 1 本目の 1 行（counts の文は、木が空でも id が null の行を 1 行返す） */
type BoneRow = Pick<ListRow, "c_overdue" | "c_today" | "c_assigned" | "c_ai" | "c_approve"> & {
  id: string | null;
  parent_id: string | null;
  context: boolean;
  k0: number | null;
  k1: number;
  /** gantt のときだけ選ぶ */
  start_on?: string | null;
  due_on?: string | null;
};
const buildBones = (q: ListQuery, today: string, counts: boolean): { text: string; values: unknown[] } => {
  const values: unknown[] = [q.view === "mine", today, q.titleLike, q.number, q.scopeId];
  const add = (v: unknown): string => `$${values.push(v)}`;
  const conds = q.filters.map((f) => f.def.sql(f.value, add)).filter((x): x is string => x !== null);
  return { text: bonesSql(q.gantt ? GANTT_KEYS : boneKeys(SORTS[q.sort]), conds, counts, q.gantt), values };
};
const IDS = FILTERS.find((f) => f.name === "ids")!;
/** 頁の行の中身を読む問い合わせ：絞り込みを外して ids だけにした一覧（絞り込みの外の親も同じ形で読む）。見せる欄と追加項目の値は元のまま */
const rowsQuery = (q: ListQuery, ids: readonly string[]): ListQuery => ({
  ...q,
  view: "all",
  titleLike: null,
  number: null,
  scopeId: null,
  cursor: null,
  limit: ids.length,
  filters: [{ def: IDS, value: ids }, ...q.filters.filter((f) => f.def.name === "cf_fields")],
});

const toItem = (r: ListRow, fields: readonly FieldKey[], withCustom: boolean) => ({
  id: r.id,
  number: r.number,
  title: r.title,
  kind: { id: r.kind_id, name: r.kind_name, color_key: r.kind_color_key },
  stage: { id: r.stage_id, name: r.stage_name, key: r.stage_key, color_key: r.stage_color_key },
  assignee: r.assignee_id ? { id: r.assignee_id, display_name: r.assignee_name ?? "" } : null,
  delegated_to_clone: r.delegated_to_clone,
  due_on: r.due_on,
  overdue: r.overdue,
  updated_at: r.updated_at.toISOString(),
  parent_ticket_id: r.parent_ticket_id,
  depth: r.depth,
  scope: r.scope ?? null,
  ...Object.fromEntries(extraFields(fields).map((k) => [k, r[`f_${k}`] ?? null])),
  ...(withCustom ? { custom: r.custom ?? {} } : {}),
});

/** 数の札（数の行は ::int で整数）。数の行が無いのは起きない（集計は常に 1 行）が、無ければ 0 にせず落とす */
function countsOf(
  r: Partial<Pick<ListRow, "c_overdue" | "c_today" | "c_assigned" | "c_ai" | "c_approve">> | undefined,
): Counts {
  if (r?.c_overdue === undefined) throw new Error("数の札の行が返らなかった");
  return { overdue: r.c_overdue, today: r.c_today!, assigned: r.c_assigned!, ai: r.c_ai!, approve: r.c_approve! };
}

const treeFields = (r: TreeRow) => ({
  tree: { depth: r.depth, parent_id: r.parentId, child_count: r.childCount, context: r.context },
});
/** 木の並びの 1 頁（tree=true・gantt=true） */
async function readTreePage(cl: pg.PoolClient, q: ListQuery): Promise<HookReply> {
  const today = todayJst();
  const counted = q.view === "mine" && q.treeCursor === null; // 数の札は自分に関わるものの 1 回目だけ（平らな一覧と同じ）
  const first = buildBones(q, today, counted);
  const got = (await cl.query<BoneRow>(first.text, first.values)).rows;
  const bones = got.flatMap((r): GanttBone[] => {
    if (r.id === null) return [];
    const dates = { start: r.start_on ?? null, due: r.due_on ?? null };
    return [{ id: r.id, parentId: r.parent_id, context: r.context, k0: r.k0, k1: r.k1, ...dates }];
  });
  const gantt = q.gantt ? buildGantt(bones) : null;
  const tree: Tree = gantt ? gantt.tree : buildTree(bones, SORTS[q.sort].dir);
  const { rows, more } = pageOf(tree, q.treeCursor, q.limit);
  const ids = rows.map((r) => r.id);
  const second = ids.length > 0 ? build(rowsQuery(q, ids), today) : null;
  const found = second ? (await cl.query<ListRow>(second.text, second.values)).rows : [];
  const byId = new Map(found.map((r) => [r.id, r]));
  const withCustom = customFieldsOf(q).length > 0;
  return {
    status: 200,
    body: {
      data: rows.flatMap((r) => {
        const row = byId.get(r.id);
        const span = gantt ? { span: gantt.spans.get(r.id)! } : {};
        return row ? [{ ...toItem(row, q.fields, withCustom), ...treeFields(r), ...span }] : [];
      }),
      meta: {
        next_cursor: more ? encodeTreeCursor(tree, rows[rows.length - 1]!, q.view, q.gantt ? "gantt" : q.sort) : null,
        tree: { total: tree.total, context_total: tree.contextTotal },
        ...(gantt ? { period: gantt.period } : {}),
        ...(counted ? { counts: countsOf(got[0]) } : {}),
      },
    },
  };
}

const nextCursor = (q: ListQuery, last: ListRow): string =>
  encodeCursor({
    view: q.view,
    sort: q.sort,
    vals: SORTS[q.sort].tieUpdated ? [last.sort_key, last.updated_key] : [last.sort_key],
    id: last.id,
  });

/** 形に合うのに今の状態では読めない続きの鍵：409・E-LST-001（欄なし・DB に行かない）。画面は鍵なしで最初から読み直す */
function unreadableCursor(): HookReply {
  const e = new KanameError("E-LST-001");
  return { status: e.status, body: e.toJSON() };
}

function invalid(
  code: "VALIDATION_ERROR" | "E-VAL-017" | "E-VAL-018",
  details: { field: string; message: string }[],
): HookReply {
  if (code === "VALIDATION_ERROR") return { status: 422, body: { error: "validation_failed", code, details } };
  const e = new KanameError(code);
  const field = details[0]?.field ?? "body";
  return {
    status: e.status,
    body: { ...e.toJSON(), field, details: details.map((d) => ({ field: d.field, message: e.entry.message })) },
  };
}

export function createTicketListHooks(appPool: pg.Pool): Record<string, Hook> {
  return {
    listTickets: {
      before: async (a: HookArgs) => {
        const parsed = parseListQuery(a.c.req.query());
        if (!parsed.ok) return parsed.code === "E-LST-001" ? unreadableCursor() : invalid(parsed.code, parsed.details);
        const q = parsed.value;
        if (q.tree) return withTenant(appPool, a.ctx, (cl) => readTreePage(cl, q));
        const { text, values } = build(q, todayJst());
        const all = await withTenant(appPool, a.ctx, async (cl) => (await cl.query<ListRow>(text, values)).rows);
        const withCustom = customFieldsOf(q).length > 0;
        const counts = withCounts(q) ? countsOf(all[0]) : null;
        const rows = counts ? all.filter((r) => r.id !== null) : all; // counts の文は一覧が 0 件でも数の行を 1 行返す
        const page = q.byDay ? rows : rows.slice(0, q.limit);
        const more = !q.byDay && rows.length > q.limit;
        return {
          status: 200,
          body: {
            data: page.map((r) => toItem(r, q.fields, withCustom)),
            meta: {
              next_cursor: more ? nextCursor(q, page[page.length - 1]!) : null,
              ...(counts ? { counts } : {}),
              ...(q.byDay ? { days: dayCounts(rows) } : {}),
            },
          },
        };
      },
    },
  };
}
