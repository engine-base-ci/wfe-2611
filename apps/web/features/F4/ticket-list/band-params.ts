// 検索条件の帯（K-1446・D-128.195）の URL の組 ⇔ 帯の値の純粋な関数。一覧・カレンダー（K-1447）・ガント（K-1448）が同じ物を使う。
//   帯の欄は頁の URL に置き、一覧の口 listTickets にそのまま送る（kind_ids・assignee_ids は K-1449・priority は K-1429）。
//   前の 1 個の欄（kind_id・assignee_id・保存した見方や古い URL）も読み、帯で替えたら並びの欄に寄せる。
//   マイルストーン milestone_id（MILESTONE_KEY・keepMilestone）は K-1495 が足す
import { isUuid } from "@kaname/contracts";
import { CF_KEY, cleanCf } from "./custom-fields";

type Extra = Readonly<Record<string, string>>;

/** 帯のマイルストーンの欄（1 つ・uuid・K-1495） */
export const MILESTONE_KEY = "milestone_id";

/** 帯が持つ URL の欄（並びの欄と前の 1 個の欄・マイルストーン）。カレンダー・ガントの読みとタブの道もこの並びで送る・引き継ぐ */
export const BAND_KEYS = [
  "stage_id",
  "done",
  "kind_ids",
  "kind_id",
  "assignee_ids",
  "assignee_id",
  "priority",
  "delegated",
  MILESTONE_KEY,
  // 会社の追加項目の絞り込み（1 つの欄に全部の項目・K-1596）
  CF_KEY,
] as const;

/** 並びの欄で一度に送れる数（口 listTickets の上限・K-1449・K-1429）。帯の部品 filter-bar.tsx の FILTER_PICK_MAX と同じ値。
 *  この純粋な関数のファイルは画面の部品（KSelect・CSS）を読まない（単体の試験がブラウザの部品を引き込まない）ので、ここに置く */
export const BAND_PICK_MAX = 8;

/** 優先度の key の形（K-1422 の ticket_priorities.key） */
const PRIORITY_KEY = /^[a-z0-9-]{1,40}$/;
const BOOL = new Set(["true", "false"]);

const split = (v: string | undefined): string[] => (v ?? "").split(",").filter((s) => s !== "");
const uniq = (xs: readonly string[]): string[] => xs.filter((x, i) => xs.indexOf(x) === i);

/** コンマで割り、形の合う物を重なりなく前から BAND_PICK_MAX まで */
function cleanList(raw: string, ok: (v: string) => boolean): string[] {
  return uniq(split(raw).filter(ok)).slice(0, BAND_PICK_MAX);
}

/** 1 つの欄の値を整えた物（外すなら null） */
function cleanOne(key: string, value: string): string | null {
  switch (key) {
    case "kind_ids":
    case "assignee_ids": {
      const list = cleanList(value, isUuid);
      return list.length ? list.join(",") : null;
    }
    case "kind_id":
    case "assignee_id":
      return isUuid(value) ? value : null;
    case "priority": {
      const list = cleanList(value, (v) => PRIORITY_KEY.test(v));
      return list.length ? list.join(",") : null;
    }
    case "delegated":
    case "done":
      return BOOL.has(value) ? value : null;
    // マイルストーンは uuid の 1 つだけ（コンマで 2 つは uuid でない）。口の id は小文字なので小文字にそろえる
    case MILESTONE_KEY:
      return isUuid(value) ? value.toLowerCase() : null;
    // 追加項目：形の合う組だけを残す（custom-fields.ts・K-1596）
    case CF_KEY:
      return cleanCf(value);
    default:
      return value;
  }
}

/** 並びの欄（コンマ）と前の 1 個の欄を、並びを保って重なりなく返す */
export function listOf(extra: Extra, many: string, one: string): string[] {
  return uniq([...split(extra[many]), ...split(extra[one])]);
}

/** 並びの欄を values にし、前の 1 個の欄を外した新しい組（空なら並びの欄も外す） */
export function withList(extra: Extra, many: string, one: string, values: readonly string[]): Record<string, string> {
  const rest = Object.fromEntries(Object.entries(extra).filter(([k]) => k !== many && k !== one));
  const list = uniq(values);
  return list.length ? { ...rest, [many]: list.join(",") } : rest;
}

/** マスタに在る key だけを、並びを保って返す */
export function keepKnown(keys: readonly string[], master: readonly { key: string }[]): string[] {
  return keys.filter((k) => master.some((m) => m.key === k));
}

/** 手で打った URL の形の外を、口に送る前に落とした新しい組（入口と同じ isUuid で確かめる・入口で 422 になる値を送らない）。ほかの欄はそのまま */
export function cleanBand(extra: Extra): Record<string, string> {
  return Object.fromEntries(
    Object.entries(extra).flatMap(([k, v]) => {
      const c = cleanOne(k, v);
      return c === null ? [] : [[k, c] as const];
    }),
  );
}

/** 見え方を切り替えるとき：今の URL の帯の欄（BAND_KEYS）だけを行き先の問い合わせに足した新しい組（view・scope は行き先のまま・ほかは足さない） */
export function carryBand(target: URLSearchParams, current: URLSearchParams): URLSearchParams {
  const out = new URLSearchParams(target);
  for (const k of BAND_KEYS) {
    const v = current.get(k);
    if (v !== null && v !== "") out.set(k, v);
  }
  return out;
}

/** マスタを読めたとき（ok）だけ、マスタに無い id を null にする（読む前・読めないときは id のまま。cleanBand の後なので小文字どうしで比べる） */
export function keepMilestone(
  id: string | null,
  known: readonly { id: string }[],
  state: "loading" | "ok" | "error",
): string | null {
  if (id === null) return null;
  if (state !== "ok") return id;
  return known.some((m) => m.id === id) ? id : null;
}
