// 検索条件の帯の URL の欄（純粋な関数・K-1446 が作る。K-1495 が節目 milestone_id を足す）。
//   この葉（K-1495）の版は、節目に要る所（BAND_KEYS・cleanBand・carryBand と MILESTONE_KEY・keepMilestone）と、運んだ試験 k1446-band.test.ts が読む
//   listOf・withList と、容れ物 FilterBand が読む keepKnown を K-1446 の版の名前どおりに持つ。K-1446 の版と段の枝で合わせるときは両方を残す（K-1495.md「入れる順」）
import { isUuid } from "@kaname/contracts";

type Extra = Readonly<Record<string, string>>;

/** 帯の節目の欄（1 つ・uuid・K-1495） */
export const MILESTONE_KEY = "milestone_id";

/** 帯の欄（前の 1 個の欄 kind_id・assignee_id も読む）。カレンダー・ガントの読みとタブの道もこの並びで送る・引き継ぐ */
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
] as const;

/** 種別・担当者・優先度で一度に送れる数（口の上限・K-1449・K-1429） */
const PICK_MAX = 8;
const PRIORITY_KEY = /^[a-z0-9-]{1,40}$/;
const BOOL = new Set(["true", "false"]);

/** コンマで割り、形の合う物を重なりなく前から max まで */
function cleanList(raw: string, ok: (v: string) => boolean): string[] {
  const seen = [...new Set(raw.split(",").filter((v) => v !== "" && ok(v)))];
  return seen.slice(0, PICK_MAX);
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
    // 節目は uuid の 1 つだけ（コンマで 2 つは uuid でない）。口の id は小文字なので小文字にそろえる
    case MILESTONE_KEY:
      return isUuid(value) ? value.toLowerCase() : null;
    default:
      return value;
  }
}

/** extra[many] をコンマで割った物と extra[one] を、並びを保って重なりなく */
export function listOf(extra: Extra, many: string, one: string): string[] {
  const all = [...(extra[many]?.split(",") ?? []), ...(extra[one] ? [extra[one]] : [])];
  return [...new Set(all.filter((v) => v !== ""))];
}

/** many を values のコンマ（空なら欄を外す）にし、one を外した新しい組（前の 1 個の欄を並びに寄せる） */
export function withList(extra: Extra, many: string, one: string, values: readonly string[]): Record<string, string> {
  const rest = Object.fromEntries(Object.entries(extra).filter(([k]) => k !== many && k !== one));
  return values.length ? { ...rest, [many]: values.join(",") } : rest;
}

/** マスタに在る key だけを、並びを保って返す */
export function keepKnown(keys: readonly string[], master: readonly { key: string }[]): string[] {
  return keys.filter((k) => master.some((m) => m.key === k));
}

/** 手で打った URL の形の外を、口に送る前に落とした新しい組（入口と同じ isUuid で確かめる） */
export function cleanBand(extra: Extra): Record<string, string> {
  return Object.fromEntries(
    Object.entries(extra).flatMap(([k, v]) => {
      const c = cleanOne(k, v);
      return c === null ? [] : [[k, c] as const];
    }),
  );
}

/** 今の URL の帯の欄（BAND_KEYS）だけを行き先の問い合わせに足した新しい組（view・scope は行き先のまま・ほかは足さない） */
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
