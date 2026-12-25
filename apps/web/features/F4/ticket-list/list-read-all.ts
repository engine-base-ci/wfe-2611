// 木にする一覧の読み（K-1594）。口は一覧の listTickets だけ（契約は変えない・ids は K-1592 が足した欄）。
//   行：画面の問い合わせ（view・帯の欄・言葉・scope_id・sort）に limit=100 を付け、next_cursor が無くなるまで続けて読む。
//     読むのは 2,000 件まで（LIST_CAP）。それより多ければ止めて capped（画面が帯で絞るように一言）。
//   絞り込みの外の親：答えの行の親で答えに無い物を ids（uuid をコンマで 100 個まで）で読み、その親の親もたどる（DEPTH_MAX 段まで）。
//     帯の欄・言葉・scope_id は付けない（別のグループの親も見えれば出す）。見えない親は口が答えない（出さない）。答えのうち頼んだ id だけを使う。
//     ガント（features/F7/gantt/gantt-read.ts の readParents）と同じ読み方：同じ段の 100 個ずつの組は同時に PARENT_POOL 本まで（K-1672）。
//     1 つでも失敗したら（429 も）残りの組は始めない。失敗の答えは最初に失敗した口の物（429 の待つ秒もその答えから）。
//   途中の 1 回でも失敗したら、読んだ分を捨てて失敗の答え（半端な木を出さない）。partial＝最初のページは読めた後の失敗（呼ぶ側が前の行を残すかを決める）。
//   止める：signal（AbortSignal）を口まで渡す。止めた読みは aborted（失敗にしない・呼ぶ側は何も描かない）。
//   その行だけ読み直す（readPatch）：窓から消した・元に戻した行と手元の子孫を ids で 1 回読み、手元の行と差し替える（全部は読み直さない）。
//   かかった時間は performance.measure（名前 LIST_READ_MEASURE・detail に件数と口の回数）に残す（2,000 件の読みの実測に使う・画面には出さない）
import { isUuid } from "@kaname/contracts";
import { DEPTH_MAX } from "@/features/F7/gantt/gantt-period";
import { PARENT_POOL } from "@/features/F7/gantt/gantt-read";
import { call, type CallErr, type CallResult } from "@/lib/api/call";
import { LIST_CAP, TREE_PAGE_SIZE, missingParentIds } from "./list-tree";
import type { ListItem } from "./use-ticket-list";

/** ids に 1 回で並べる数（口の上限と同じ） */
const IDS_LIMIT = 100;
/** 読みにかかった時間の記録の名前（performance.getEntriesByName で読む） */
export const LIST_READ_MEASURE = "kaname:list-tree-read";

type ListResult = CallResult<"listTickets">;
export type ListQueryBase = Record<string, string | number> & { view: "mine" | "all" };

/** 読めなかった：aborted＝止めた（失敗ではない）。result は失敗した口の答え（届かなかったら null）。
 *  partial＝最初のページが読めた後（続きのページ・親の読み）で失敗した */
export type ReadFail = { ok: false; aborted: boolean; result: CallErr | null; partial: boolean };

export type ReadAll =
  | {
      ok: true;
      rows: ListItem[];
      /** 絞り込みの外の親（ids で読んだ行） */
      parents: ListItem[];
      capped: boolean;
      /** 最初の答えの meta（数の札） */
      meta: Record<string, unknown>;
    }
  | ReadFail;

/** その行だけ読み直した答え（手元の行と絞り込みの外の親を差し替えた物） */
export type ReadPatch = { ok: true; rows: ListItem[]; parents: ListItem[] } | ReadFail;

const listOf = (data: unknown): ListItem[] => (Array.isArray(data) ? (data as ListItem[]) : []);
const cursorOf = (meta: Record<string, unknown>): string | null =>
  typeof meta["next_cursor"] === "string" && meta["next_cursor"] ? meta["next_cursor"] : null;
const failOf = (result: ListResult | null, signal: AbortSignal | undefined, partial: boolean): ReadFail => ({
  ok: false,
  aborted: signal?.aborted === true,
  result: result && !result.ok ? result : null,
  partial,
});

/** 口を 1 回呼ぶ。届かなかった・止めたときは null（止めたかは signal.aborted で見分ける） */
async function ask(query: Record<string, string | number>, signal?: AbortSignal): Promise<ListResult | null> {
  if (signal?.aborted) return null;
  try {
    return await call("listTickets", {
      query: query as ListQueryBase & { limit: number },
      screenId: "tickets",
      ...(signal ? { signal } : {}),
    });
  } catch {
    return null;
  }
}

function record(start: number, detail: { rows: number; parents: number; calls: number; capped: boolean }): void {
  try {
    performance.measure(LIST_READ_MEASURE, { start, end: performance.now(), detail });
  } catch {
    // 記録できないブラウザでは残さない（読みは続ける）
  }
}

/** ids を 100 個ずつ、同時に PARENT_POOL 本まで読む（query に ids と limit を足す）。答えのうち頼んだ id だけを、頼んだ組の順で返す。
 *  失敗したら残りの組を始めずに、最初に失敗した答え */
async function askIds(
  query: Record<string, string | number>,
  ids: readonly string[],
  signal: AbortSignal | undefined,
  onCall: () => void,
): Promise<ListItem[] | { failed: ListResult | null }> {
  const groups = Array.from({ length: Math.ceil(ids.length / IDS_LIMIT) }, (_, i) =>
    ids.slice(i * IDS_LIMIT, (i + 1) * IDS_LIMIT),
  );
  const found = new Map<number, ListItem[]>();
  const run: { next: number; failed: { failed: ListResult | null } | null } = { next: 0, failed: null };
  const worker = async (): Promise<void> => {
    while (run.failed === null && run.next < groups.length) {
      const at = run.next++;
      const asked = new Set(groups[at]);
      onCall();
      const res = await ask({ ...query, ids: [...asked].join(","), limit: IDS_LIMIT }, signal);
      if (!res?.ok) {
        run.failed ??= { failed: res };
        return;
      }
      found.set(
        at,
        listOf(res.data).filter((r) => asked.has(r.id)),
      );
    }
  };
  await Promise.all(Array.from({ length: Math.min(PARENT_POOL, groups.length) }, worker));
  return run.failed ?? groups.flatMap((_, i) => found.get(i) ?? []);
}

/** 答えに無い親を ids で読む（親の親も）。失敗したらその答え */
async function readParents(
  rows: readonly ListItem[],
  signal: AbortSignal | undefined,
  onCall: () => void,
): Promise<ListItem[] | { failed: ListResult | null }> {
  const have = new Set(rows.map((r) => r.id));
  const got: ListItem[] = [];
  // uuid でない id（壊れた答え）は口に送らない（422 で一覧全体を失敗にしない・その親は見えない親と同じ扱い）
  let want = missingParentIds(rows, have).filter(isUuid);
  for (let depth = 1; want.length > 0 && depth < DEPTH_MAX; depth++) {
    const answer = await askIds({ view: "all" }, want, signal, onCall);
    if (!Array.isArray(answer)) return answer;
    const found = answer.filter((r) => !have.has(r.id));
    for (const id of want) have.add(id);
    for (const r of found) have.add(r.id);
    got.push(...found);
    want = missingParentIds(found, have).filter(isUuid);
  }
  return got;
}

/** 木にする一覧を全部読む（2,000 件まで）。query は画面の問い合わせ（limit・cursor は付けない） */
export async function readAllTickets(query: ListQueryBase, signal?: AbortSignal): Promise<ReadAll> {
  const start = typeof performance === "undefined" ? 0 : performance.now();
  const out: ListItem[] = [];
  let calls = 0;
  let cursor: string | null = null;
  let meta: Record<string, unknown> | null = null;
  do {
    calls += 1;
    const res: ListResult | null = await ask(
      { ...query, limit: TREE_PAGE_SIZE, ...(cursor ? { cursor } : {}) },
      signal,
    );
    if (!res?.ok) return failOf(res, signal, meta !== null);
    meta ??= res.meta;
    const page = listOf(res.data);
    out.push(...page);
    // 空の答えに続きの鍵が付いていても続けない（同じ問い合わせを回し続けない）
    cursor = page.length > 0 ? cursorOf(res.meta) : null;
  } while (cursor && out.length < LIST_CAP);
  const rows = out.slice(0, LIST_CAP);
  const capped = out.length > LIST_CAP || cursor !== null;
  const parents = await readParents(rows, signal, () => (calls += 1));
  if (!Array.isArray(parents)) return failOf(parents.failed, signal, true);
  record(start, { rows: rows.length, parents: parents.length, calls, capped });
  return { ok: true, rows, parents, capped, meta: meta ?? {} };
}

/** ids の行と、手元の行のうちその子孫（親をたどって ids に届く行）の id */
function withDescendants(all: readonly ListItem[], ids: readonly string[]): string[] {
  const out = new Set(ids);
  // 親が組に入った行を足すのを、足す物が無くなるまで（段は DEPTH_MAX まで）
  for (let n = 0; n < DEPTH_MAX; n++) {
    const before = out.size;
    for (const r of all) if (r.parent_ticket_id && out.has(r.parent_ticket_id)) out.add(r.id);
    if (out.size === before) break;
  }
  return [...out];
}

/** その行だけ読み直す：ids の行（と手元の子孫）を今の問い合わせ＋ ids で 1 回読み、手元の行と差し替える。
 *    答えに在る行は今の値に替える（手元に無ければ先頭に足す＝元に戻した行）。答えに無い行は外す（消した・条件に合わなくなった）。
 *    その後、親が手元に無い行があれば絞り込みの外の親を読み直す（無ければ口を呼ばない） */
export async function readPatch(
  query: ListQueryBase,
  cur: { rows: readonly ListItem[]; parents: readonly ListItem[] },
  ids: readonly string[],
  signal?: AbortSignal,
): Promise<ReadPatch> {
  const want = withDescendants([...cur.rows, ...cur.parents], ids).filter(isUuid);
  const answer = await askIds(query, want, signal, () => undefined);
  if (!Array.isArray(answer)) return failOf(answer.failed, signal, true);
  const now = new Map(answer.map((r) => [r.id, r]));
  const asked = new Set(want);
  const had = new Set(cur.rows.map((r) => r.id));
  const kept = cur.rows.flatMap((r) => (asked.has(r.id) ? (now.has(r.id) ? [now.get(r.id)!] : []) : [r]));
  const rows = [...answer.filter((r) => !had.has(r.id)), ...kept];
  const parents = await readParents(rows, signal, () => undefined);
  if (!Array.isArray(parents)) return failOf(parents.failed, signal, true);
  return { ok: true, rows, parents };
}
