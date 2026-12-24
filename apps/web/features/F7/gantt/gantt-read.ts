// ガントの棒の読み手（K-1592）。口の呼び方（list）を引数に取る純な手順（部品も時計も読まない・単体の試験が呼んだ数を数える）。
//   棒：fields=start_on・sort=due_on・limit=100 を next_cursor が無くなるまで・2,000 件（GANTT_CAP）で止める。
//   上限を超えたとき（帯が完了の欄を持たないときだけ）：完了以外（done=false）を期限の近い順に 2,000 件まで読み、足りない分を完了（done=true）で埋める。
//     一覧の口に「期限の新しい順」の並びが無いので、完了の分は期限の古い順（決めは「新しい期限からさかのぼる」・口に並びが要る）。
//   絞り込みの外の親：出す行（期限のある行）の親で手元に無い物だけを ids（100 個ずつ）で読む。同じ段の中は同時に PARENT_POOL 本まで・段は 5 段まで。
//   1 行だけの読み直し（readOne）：棒を動かした・日を入れた後に、その id だけを ids で読む。
//   どの読みも signal を口に渡す（先の読みが要らなくなったら止まる）
import { DEPTH_MAX, GANTT_CAP, mergeByDue, wantedParents, type Row } from "./gantt-period";

/** 棒の口の 1 回の件数 */
export const BAR_LIMIT = 100;
/** ids に 1 回で並べる数（口の上限と同じ） */
export const IDS_LIMIT = 100;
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

/** 上限を超えたときの組：完了以外を先に、残りを完了で埋める（どちらも期限の順・合わせて期限の順） */
async function overCap(list: ListFn, query: Query, signal?: AbortSignal): Promise<Row[]> {
  const open = await pages(list, { ...query, done: "false" }, GANTT_CAP, signal);
  const room = GANTT_CAP - open.rows.length;
  if (room <= 0) return open.rows;
  const done = await pages(list, { ...query, done: "true" }, room, signal);
  return mergeByDue(open.rows, done.rows).slice(0, GANTT_CAP);
}

/** 棒の行と絞り込みの外の親を読む。base は view・scope_id・帯の欄・言葉 */
export async function readBars(
  list: ListFn,
  base: Readonly<Record<string, string>>,
  signal?: AbortSignal,
): Promise<Bars> {
  const query = { ...base, fields: "start_on", sort: "due_on" };
  const all = await pages(list, query, GANTT_CAP, signal);
  const rows = all.more && base["done"] === undefined ? await overCap(list, query, signal) : all.rows;
  return { rows, parents: await readParents(list, rows, rows, signal), capped: all.more };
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

/** その id の 1 行だけを読む（帯の欄・言葉は付けない）。答えに無ければ null（消えた・見えなくなった） */
export async function readOne(list: ListFn, id: string, signal?: AbortSignal): Promise<Row | null> {
  const page = await list({ view: "all", ids: id, fields: "start_on", limit: 1 }, signal);
  return page.rows.find((r) => idOf(r) === id) ?? null;
}
