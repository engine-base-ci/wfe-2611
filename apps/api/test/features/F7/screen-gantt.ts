// K-1678 の試験が正しい答えとして使う、前のガントの画面の読み方と行の木（K-1592 の readBars・treeOf・periodOf・前の作りのまま）。
//   画面は口の木の並び・棒の範囲・期間をそのまま出すようになり、画面の側からは消した。
//   apps/api/src のガント（gantt.ts）とは別に書かれた作りなので、比べる相手として試験の中に残す（製品のコードからは読まない）。どれも口の呼び方を引数に取る純な手順。
//   読み：完了以外（期限の近い順）→ 残りを完了（期限の新しい順）で 2,000 件まで → 出す行の親で答えに無い物を ids で（5 段まで）
//   行の木：期限のある行と、その親・祖父母。期限の無い親は子の範囲。答えに無く ids で読んだ親は「絞り込みの外の親」（ctx）
/** 棒の口を読む上限（K-1592・これより多ければ止めて、帯で絞るように一言） */
export const GANTT_CAP = 2000;
/** 親をたどる段の数（一覧の口の depth と同じ 5 段） */
export const DEPTH_MAX = 5;

export type Row = Record<string, unknown>;
export interface Range {
  /** 最初の日と最後の日（どちらも含む・YYYY-MM-DD） */
  from: string;
  to: string;
}

const DAY_MS = 86_400_000;
const pad = (n: number) => String(n).padStart(2, "0");
const toDate = (ymd: string) => new Date(`${ymd}T00:00:00Z`);
const toYmd = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const addDays = (ymd: string, n: number): string => toYmd(new Date(toDate(ymd).getTime() + n * DAY_MS));
const weekday = (ymd: string): number => toDate(ymd).getUTCDay();
const mondayOf = (ymd: string): string => addDays(ymd, -((weekday(ymd) + 6) % 7));
const sundayOf = (ymd: string): string => addDays(ymd, (7 - weekday(ymd)) % 7);
/** その月の 1 日から n か月ずらした月の 1 日 */
const monthStart = (ymd: string, n: number): string => {
  const d = toDate(ymd);
  return toYmd(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1)));
};
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const min = (a: string, b: string): string => (a < b ? a : b);
const max = (a: string, b: string): string => (a > b ? a : b);

/** 棒の日付（開始が無ければ期限・開始と期限が逆なら入れ替えない＝小さい方から大きい方） */
export interface Span {
  start: string;
  end: string;
}

/** 期間（spans は出す組の棒だけ。絞り込みの外の親とマイルストーンは渡さない） */
export function periodOf(spans: readonly Span[], today: string, scale: "day" | "week" | "month"): Range {
  let a = today;
  let b = today;
  for (const s of spans) {
    a = min(a, min(s.start, s.end));
    b = max(b, max(s.start, s.end));
  }
  if (scale === "month") return { from: monthStart(a, -1), to: addDays(monthStart(b, 2), -1) };
  return { from: mondayOf(addDays(a, -7)), to: sundayOf(addDays(b, 7)) };
}

/** 木の 1 行（並べた順） */
export interface TreeNode {
  row: Row;
  id: string;
  /** 木の上の親の id（最上位は空） */
  parentId: string;
  /** 下に出す子がある */
  parent: boolean;
  /** 絞り込みの外の親（ids で読んだ行） */
  ctx: boolean;
  start: string;
  end: string;
}

/** 行の木。items は棒の口の答え（期限の無い行も含む・答えの順）、ctxParents は ids で読んだ親 */
export function treeOf(items: readonly Row[], ctxParents: readonly Row[] = []): TreeNode[] {
  const own = new Map<string, Row>();
  for (const r of items) own.set(str(r["id"]), r);
  const ctx = new Map<string, Row>();
  for (const r of ctxParents) if (!own.has(str(r["id"]))) ctx.set(str(r["id"]), r);
  const rowOf = (id: string): Row | undefined => own.get(id) ?? ctx.get(id);
  // 位置：期限のある行は答えの順の位置。位置を持たない親（期限の無い親・絞り込みの外の親）は、その下で一番早く出る子の位置
  const rank = new Map<string, number>();
  const shown = new Set<string>();
  const dated = items.filter((r) => str(r["due_on"]) !== "");
  dated.forEach((r, i) => {
    const id = str(r["id"]);
    if (rank.has(id)) return;
    rank.set(id, i);
    shown.add(id);
  });
  dated.forEach((r, i) => {
    let p = str(r["parent_ticket_id"]);
    for (let n = 1; p && n < DEPTH_MAX && rowOf(p); n++) {
      shown.add(p);
      if (!rank.has(p)) rank.set(p, i);
      p = str(rowOf(p)!["parent_ticket_id"]);
    }
  });
  const parentOf = (id: string): string => {
    const p = str(rowOf(id)?.["parent_ticket_id"]);
    return p && shown.has(p) && p !== id ? p : "";
  };
  const kids = new Map<string, string[]>();
  const roots: string[] = [];
  for (const id of shown) {
    const p = parentOf(id);
    if (!p) roots.push(id);
    else if (kids.has(p)) kids.get(p)!.push(id);
    else kids.set(p, [id]);
  }
  const byRank = (a: string, b: string) => (rank.get(a) ?? 0) - (rank.get(b) ?? 0);
  const spanOf = new Map<string, Span>();
  const span = (id: string, seen: Set<string>): Span | null => {
    const r = rowOf(id)!;
    const due = str(r["due_on"]);
    if (due) return { start: str(r["start_on"]) || due, end: due };
    if (seen.has(id)) return null;
    seen.add(id);
    let out: Span | null = null;
    for (const k of kids.get(id) ?? []) {
      const s = span(k, seen);
      if (s) out = out ? { start: min(out.start, s.start), end: max(out.end, s.end) } : s;
    }
    return out;
  };
  for (const id of shown) {
    const s = span(id, new Set());
    if (s) spanOf.set(id, s);
  }
  const out: TreeNode[] = [];
  const done = new Set<string>();
  const walk = (id: string) => {
    if (done.has(id)) return;
    done.add(id);
    const s = spanOf.get(id);
    const children = [...(kids.get(id) ?? [])].sort(byRank);
    if (s)
      out.push({
        row: rowOf(id)!,
        id,
        parentId: parentOf(id),
        parent: children.length > 0,
        ctx: ctx.has(id),
        start: s.start,
        end: s.end,
      });
    for (const k of children) walk(k);
  };
  for (const id of roots.sort(byRank)) walk(id);
  return out;
}

/** 並びの鍵（期限の順・期限の無い行は最後＝口の並び coalesce(due_on, infinity) と同じ） */
const dueKey = (r: Row): string => str(r["due_on"]) || "9999-99-99";

/** 出す行（期限のある行）から親をたどり、手元に無い最初の親の id（重なりなし）。手元（known）に在る親はその先をたどる（5 段まで）。
 *  asked は頼み済みの id（答えに来なかった＝見えない親は二度と頼まない）。期限の無い行の親は頼まない（棒にならない行の親は出さない） */
export function wantedParents(
  rows: readonly Row[],
  known: ReadonlyMap<string, Row>,
  asked: ReadonlySet<string>,
): string[] {
  const out = new Set<string>();
  for (const r of rows) {
    if (!str(r["due_on"])) continue;
    const seen = new Set([str(r["id"])]);
    let p = str(r["parent_ticket_id"]);
    for (let n = 1; p && n < DEPTH_MAX && !seen.has(p); n++) {
      const row = known.get(p);
      if (!row) {
        if (!asked.has(p)) out.add(p);
        break;
      }
      seen.add(p);
      p = str(row["parent_ticket_id"]);
    }
  }
  return [...out];
}

/** 口の並び（sort=due_on）と同じ順：期限の近い順（期限の無い行は最後）→ 更新の新しい順 → id。
 *  更新の時刻がどちらかに無ければ、その 2 行は並べ替えない（渡した順のまま＝安定な並べ替え） */
function byDue(a: Row, b: Row): number {
  const [ka, kb] = [dueKey(a), dueKey(b)];
  if (ka !== kb) return ka < kb ? -1 : 1;
  const [ua, ub] = [str(a["updated_at"]), str(b["updated_at"])];
  if (!ua || !ub) return 0;
  if (ua !== ub) return ua > ub ? -1 : 1;
  const [ia, ib] = [str(a["id"]), str(b["id"])];
  return ia === ib ? 0 : ia < ib ? -1 : 1;
}

/** 2 つの組（完了以外と完了）を、口の並びと同じ期限の順の 1 つに合わせる（同じ id は first を残す・期限の無い行は最後）。
 *  first（口が期限の順で返した答え）の並びは変えない（行の木の「答えの順」を崩さない）。second だけをここで期限の近い順に並べ直し
 *  （期限の新しい順で届いてもよい・同じ期限の中の順は届いた順＝更新の新しい順のまま）、first の行より先に来る物をその前に差し込む */
export function mergeByDue(first: readonly Row[], second: readonly Row[]): Row[] {
  const have = new Set(first.map((r) => str(r["id"])));
  const rest = second.filter((r) => !have.has(str(r["id"]))).sort(byDue);
  let at = 0;
  const head = first.flatMap((r) => {
    const from = at;
    while (at < rest.length && byDue(rest[at]!, r) < 0) at += 1;
    return [...rest.slice(from, at), r];
  });
  return [...head, ...rest.slice(at)];
}

/** 棒の口の 1 回の件数 */
export const BAR_LIMIT = 100;
/** ids に 1 回で並べる数（口の上限と同じ） */
export const IDS_LIMIT = 100;
/** 完了を読む並び（期限の新しい順・口の SORT_KEYS） */
export const DONE_SORT = "due_on_desc";
/** 親を読む口を同時に呼ぶ数 */
export const PARENT_POOL = 4;

export interface ListPage {
  rows: Row[];
  cursor: string | null;
}
type Query = Readonly<Record<string, string | number>>;
/** 一覧の口を 1 回呼ぶ（失敗は投げる） */
export type ListFn = (query: Query, signal?: AbortSignal) => Promise<ListPage>;

export interface Bars {
  rows: Row[];
  /** 絞り込みの外の親（ids で読んだ行） */
  parents: Row[];
  /** 上限（2,000 件）で止めた */
  capped: boolean;
}

const idOf = (r: Row): string => String(r["id"]);

/** next_cursor が無くなるか max 件になるまで読む */
async function pages(
  list: ListFn,
  query: Query,
  max: number,
  signal?: AbortSignal,
): Promise<{ rows: Row[]; more: boolean }> {
  let out: Row[] = [];
  let cursor: string | null = null;
  do {
    signal?.throwIfAborted();
    const page: ListPage = await list({ ...query, limit: BAR_LIMIT, ...(cursor ? { cursor } : {}) }, signal);
    out = [...out, ...page.rows];
    cursor = page.cursor;
  } while (cursor && out.length < max);
  return { rows: out.slice(0, max), more: out.length > max || cursor !== null };
}

/** 帯が完了の欄を持たないとき：完了以外を先に、残りを完了（期限の新しい順）で埋める */
async function readSplit(list: ListFn, query: Query, signal?: AbortSignal): Promise<{ rows: Row[]; more: boolean }> {
  const open = await pages(list, { ...query, done: "false" }, GANTT_CAP, signal);
  if (open.more) return open;
  // 完了以外が丁度 2,000 件でも 1 回は読む（完了が在れば上限で止めた印を付ける）
  const done = await pages(list, { ...query, done: "true", sort: DONE_SORT }, GANTT_CAP - open.rows.length, signal);
  return { rows: mergeByDue(open.rows, done.rows), more: done.more };
}

/** 棒の行と絞り込みの外の親を読む。base は view・scope_id・帯の欄・言葉 */
export async function readBars(
  list: ListFn,
  base: Readonly<Record<string, string>>,
  signal?: AbortSignal,
): Promise<Bars> {
  const query = { ...base, fields: "start_on", sort: "due_on" };
  const all =
    base["done"] === undefined ? await readSplit(list, query, signal) : await pages(list, query, GANTT_CAP, signal);
  return { rows: all.rows, parents: await readParents(list, all.rows, all.rows, signal), capped: all.more };
}

/** 並べた仕事を同時に size 本まで走らせる（答えは並べた順・1 つ落ちたら残りは始めない） */
async function pooled<T, R>(items: readonly T[], size: number, run: (item: T) => Promise<R>): Promise<R[]> {
  const out = new Map<number, R>();
  let next = 0;
  let failed = false;
  const worker = async (): Promise<void> => {
    while (!failed && next < items.length) {
      const i = next++;
      try {
        out.set(i, await run(items[i]!));
      } catch (e) {
        failed = true;
        throw e;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, worker));
  return items.map((_, i) => out.get(i)!);
}

const chunks = <T>(xs: readonly T[], n: number): T[][] =>
  Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, (i + 1) * n));

/** rows（出す行）の親のうち have に無い物を ids で読む（親の親も・5 段まで）。返すのは新しく読めた親だけ */
export async function readParents(
  list: ListFn,
  rows: readonly Row[],
  have: readonly Row[],
  signal?: AbortSignal,
): Promise<Row[]> {
  const known = new Map(have.map((r) => [idOf(r), r] as const));
  const asked = new Set<string>();
  let got: Row[] = [];
  for (let round = 1; round < DEPTH_MAX; round++) {
    const want = wantedParents(rows, known, asked);
    if (want.length === 0) break;
    const found = (
      await pooled(chunks(want, IDS_LIMIT), PARENT_POOL, async (ask) => {
        const page = await list({ view: "all", ids: ask.join(","), fields: "start_on", limit: IDS_LIMIT }, signal);
        const mine = new Set(ask);
        return page.rows.filter((r) => mine.has(idOf(r)));
      })
    )
      .flat()
      .filter((r) => !known.has(idOf(r)));
    for (const id of want) asked.add(id);
    for (const r of found) known.set(idOf(r), r);
    got = [...got, ...found];
  }
  return got;
}
