// 検索条件の帯（K-1446・D-128.195）の URL の組 ⇔ 帯の値の純粋な関数。一覧・カレンダー（K-1447）・ガント（K-1448）が同じ物を使う。
//   帯の欄は頁の URL に置き、一覧の口 listTickets にそのまま送る（kind_ids・assignee_ids は K-1449・priority は K-1429）。
//   前の 1 個の欄（kind_id・assignee_id・保存した見方や古い URL）も読み、帯で替えたら並びの欄に寄せる
import { isUuid } from "@kaname/contracts";

type Extra = Readonly<Record<string, string>>;

/** 帯が持つ URL の欄（並びの欄と前の 1 個の欄） */
export const BAND_KEYS = [
  "stage_id",
  "done",
  "kind_ids",
  "kind_id",
  "assignee_ids",
  "assignee_id",
  "priority",
  "delegated",
] as const;

/** 並びの欄で一度に送れる数（口 listTickets の上限・K-1449・K-1429）。帯の部品 filter-bar.tsx の FILTER_PICK_MAX と同じ値。
 *  この純粋な関数のファイルは画面の部品（KSelect・CSS）を読まない（単体の試験がブラウザの部品を引き込まない）ので、ここに置く */
export const BAND_PICK_MAX = 8;

/** 優先度の key の形（K-1422 の ticket_priorities.key） */
const PRIORITY_KEY = /^[a-z0-9-]{1,40}$/;
const BOOL = new Set(["true", "false"]);

const split = (v: string | undefined): string[] => (v ?? "").split(",").filter((s) => s !== "");
const uniq = (xs: readonly string[]): string[] => xs.filter((x, i) => xs.indexOf(x) === i);

/** 並びの欄（コンマ）と前の 1 個の欄を、並びを保って重なりなく返す */
export function listOf(extra: Extra, many: string, one: string): string[] {
  return uniq([...split(extra[many]), ...split(extra[one])]);
}

/** 並びの欄を values にし、前の 1 個の欄を外した新しい組（空なら並びの欄も外す） */
export function withList(extra: Extra, many: string, one: string, values: readonly string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(extra)) if (k !== many && k !== one) out[k] = v;
  const list = uniq(values);
  if (list.length > 0) out[many] = list.join(",");
  return out;
}

/** マスタに在る key だけを、並びを保って返す */
export function keepKnown(keys: readonly string[], master: readonly { key: string }[]): string[] {
  return keys.filter((k) => master.some((m) => m.key === k));
}

const cleanList = (v: string, ok: (s: string) => boolean): string =>
  uniq(split(v).filter(ok)).slice(0, BAND_PICK_MAX).join(",");

/** 手で打った URL の形の外を、口に送る前に落とす（入口で 422 になる値を送らない）。ほかの欄はそのまま */
export function cleanBand(extra: Extra): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(extra)) {
    let next: string | null = v;
    if (k === "kind_ids" || k === "assignee_ids") next = cleanList(v, isUuid);
    else if (k === "priority") next = cleanList(v, (s) => PRIORITY_KEY.test(s));
    else if (k === "kind_id" || k === "assignee_id") next = isUuid(v) ? v : null;
    else if (k === "delegated" || k === "done") next = BOOL.has(v) ? v : null;
    if (next) out[k] = next;
  }
  return out;
}

/** 見え方を切り替えるとき：今の URL の帯の欄だけを行き先の問い合わせに足す（行き先の欄はそのまま） */
export function carryBand(target: URLSearchParams, current: URLSearchParams): URLSearchParams {
  const out = new URLSearchParams(target);
  for (const k of BAND_KEYS) {
    const v = current.get(k);
    if (v) out.set(k, v);
  }
  return out;
}
