// ガントの棒の読み手（K-1592）。口の呼び方（list）を引数に取る純な手順（部品も時計も読まない・単体の試験が呼んだ数を数える）。
//   棒（帯が完了の欄を持たないとき）：捨てる読みを作らないよう、最初から 2 つに分けて読む。
//     ① 完了以外（done=false・sort=due_on・limit=100）を next_cursor が無くなるか 2,000 件（GANTT_CAP）まで。まだ続きがあれば上限で止めた印（capped）。
//     ② 残りの数だけ完了（done=true・sort=due_on_desc＝期限の新しい順）で埋める＝新しい期限からさかのぼって入る（古い完了が今日の近くを押し出さない）。
//        続きがあれば上限で止めた印。2 つを口の並びと同じ期限の順に合わせる（mergeByDue）。口は合わせて 21 回まで。
//   棒（帯が完了の欄を持つとき）：その欄のまま sort=due_on で 2,000 件まで（20 回まで）。
//   絞り込みの外の親：出す行（期限のある行）の親で手元に無い物だけを ids（100 個ずつ）で読む。同じ段の中は同時に PARENT_POOL 本まで・段は 5 段まで。
//   1 行だけの読み直し（readOne・patchOne）：棒を動かした・日を入れた後に、その id だけを帯の欄つきで読む（帯に合わなくなった行は答えに来ない＝外す）。
//   どの読みも signal を口に渡す（先の読みが要らなくなったら止まる）
import { DEPTH_MAX, GANTT_CAP, mergeByDue, patchRows, wantedParents, type Row } from "./gantt-period";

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

/** その id の 1 行だけを、帯の欄つき（base＝view・scope_id・帯の欄・言葉）で読む。答えに無ければ null（消えた・見えなくなった・帯に合わなくなった） */
export async function readOne(
  list: ListFn,
  id: string,
  base: Readonly<Record<string, string>>,
  signal?: AbortSignal,
): Promise<Row | null> {
  const page = await list({ ...base, ids: id, fields: "start_on", limit: 1 }, signal);
  return page.rows.find((r) => idOf(r) === id) ?? null;
}

/** 1 行の読み直しが使う手元の答えの出し入れ（画面は react-query の持ち物を渡す・単体の試験は作り物を渡す） */
export interface PatchDeps {
  list: ListFn;
  /** view・scope_id・帯の欄・言葉 */
  base: Readonly<Record<string, string>>;
  /** 全件を読んでいる途中か */
  fetching: () => boolean;
  /** 手元の答え（無ければ undefined） */
  get: () => Bars | undefined;
  /** 手元の答えを作り直す（元の答えは変えない） */
  set: (next: (old: Bars) => Bars) => void;
  /** 全件を読み直す */
  reload: () => void;
}
/** reload＝全件の読み直しに任せた・patched＝行を差し替えた・dropped＝行を外した・stale＝止められた（新しい読みに任せる・手元は書かない） */
export type PatchOutcome = "reload" | "patched" | "dropped" | "stale";

/** 棒を動かした・日を入れた後：その 1 行だけを読み直して手元の答えを作り直す。
 *  全件を読んでいる途中（その答えは書く前の値かもしれない）・手元に答えが無いときだけ、全件の読み直しに任せる。
 *  外した・入れた後の行の親が手元に無ければ、その親だけ ids で読む。口が落ちたら投げる（手元は書かない＝前の行のまま・全件は読み直さない） */
export async function patchOne(deps: PatchDeps, id: string, signal?: AbortSignal): Promise<PatchOutcome> {
  if (deps.fetching() || !deps.get()) {
    deps.reload();
    return "reload";
  }
  const row = await readOne(deps.list, id, deps.base, signal);
  const now = deps.get();
  if (!now || signal?.aborted) return "stale";
  const rows = patchRows(now.rows, id, row);
  const more = await readParents(deps.list, rows, [...rows, ...now.parents], signal);
  if (signal?.aborted) return "stale";
  deps.set((old) => {
    const have = new Set(old.parents.map(idOf));
    return {
      ...old,
      rows: patchRows(old.rows, id, row),
      parents: [...old.parents, ...more.filter((r) => !have.has(idOf(r)))],
    };
  });
  return row ? "patched" : "dropped";
}
