// 下絵と本番を比べる 4 つの道具（stage2-match.ts の matchMock・f9-match.ts の matchF9・f9-ws-match.ts の matchWs・
//   f12-user-match.ts の matchUser）が共通に使う、本番の側の読みと比べ方（K-1565・決める人 answer=41fdb1f577dc）。
//   本番の画面の値を読んで下絵と比べ、skip を除いた違いが残る間は上限（SETTLE_LIMIT_MS）まで読み直し、合えばそこで返す。
//   上限まで合わなければ最後に読み終えた値の違いの文を返す（本当の違いを緑にしない）。読み直しは時間で眠らず、状態で待つ形（expect の poll）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, type Page } from "@playwright/test";
import {
  compareFonts,
  compareRows,
  loadedFonts,
  readVals,
  type FidelityPair,
  type FidelityRow,
  type FidelityVals,
} from "../../../../scripts/ci/fidelity_compare.mjs";

/** 読み直しの上限（expect の既定 15 秒より短く、呼ぶ側の試験の上限 60 秒の中で幅 3 つの本当の赤が収まる） */
export const SETTLE_LIMIT_MS = 10_000;
/** 読み直しの間隔（poll の intervals。最後の値を上限まで繰り返す） */
export const SETTLE_INTERVALS_MS = [100, 250, 500, 1_000];

export interface MatchResult {
  rows: FidelityRow[];
  bad: string[];
}

/** 下絵と本番の読んだ値を役ごとに比べる。両方 0 個の役は比べない・数が違えば「当たった数」の行だけ・同じ数なら値の行。skip の「役:値」は除く */
export function compareMatch(a: {
  id: string;
  width: number;
  pairs: FidelityPair[];
  skip?: readonly string[];
  mockVals: FidelityVals[];
  appVals: FidelityVals[];
  mockFonts: string[];
  appFonts: string[];
}): MatchResult {
  const skip = new Set(a.skip ?? []);
  const rows: FidelityRow[] = [];
  a.pairs.forEach((p, i) => {
    const n = a.mockVals[i]?.__count ?? 0;
    const m = a.appVals[i]?.__count ?? 0;
    if (n === 0 && m === 0) return;
    rows.push({ part: p.name, prop: "当たった数", canvas: n, app: m, ok: n === m });
    if (n !== m) return;
    rows.push(...compareRows([p], [a.mockVals[i]!], [a.appVals[i]!]).filter((r) => r.prop !== "当たった数"));
  });
  rows.push(compareFonts(a.mockFonts, a.appFonts));
  const kept = rows.filter((r) => !skip.has(`${r.part}:${r.prop}`));
  const bad = kept
    .filter((r) => !r.ok)
    .map((r) => `${a.id} 幅 ${a.width}・${r.part}・${r.prop}：モック ${r.canvas} ／ 本番 ${r.app}`);
  return { rows: kept, bad };
}

/** attempt を bad が空になるまで読み直す。最初から空なら 1 回だけ。上限まで空にならなければ最後に読み終えた答えを返す。
 *  attempt が投げたら、前の答えを返さずその Error で投げる（上限まで待たない） */
export async function settleMatch<T extends { bad: readonly string[] }>(
  attempt: () => Promise<T>,
  limitMs: number = SETTLE_LIMIT_MS,
): Promise<{ result: T; reads: number }> {
  // 読み終えた最後の答え・読んだ回数・投げた Error（poll の輪の中から書くので、入れ物 1 つにまとめる）
  const seen: { last?: T; reads: number; failure?: { error: unknown } } = { reads: 0 };
  const once = async (): Promise<number> => {
    try {
      const got = await attempt();
      seen.last = got;
      seen.reads += 1;
      return got.bad.length;
    } catch (error: unknown) {
      // poll の中で受けて 0 を返し poll を終わらせる（後で同じ Error を投げ直す）
      seen.failure = { error };
      return 0;
    }
  };
  let timedOut: unknown;
  try {
    await expect.poll(once, { timeout: limitMs, intervals: SETTLE_INTERVALS_MS }).toBe(0);
  } catch (error: unknown) {
    timedOut = error;
  }
  const { last, reads, failure } = seen;
  if (failure) throw failure.error;
  if (last === undefined) {
    throw timedOut ?? new Error("settleMatch：読んだ答えが無い");
  }
  return { result: last, reads };
}

/** 本番の頁の値を読み、下絵の値と比べる。違いが残る間は上限まで読み直す（settleMatch） */
export async function readSettled(
  app: Page,
  a: {
    id: string;
    width: number;
    pairs: FidelityPair[];
    skip?: readonly string[];
    mockVals: FidelityVals[];
    mockFonts: string[];
  },
  limitMs?: number,
): Promise<MatchResult> {
  const { result } = await settleMatch(async () => {
    const appVals = await readVals(app, a.pairs, "app");
    const appFonts = await loadedFonts(app);
    return compareMatch({ ...a, appVals, appFonts });
  }, limitMs);
  return result;
}
