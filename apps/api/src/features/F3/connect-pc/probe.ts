// Bridge の 1 往復の確かめ（K-1510・D-191.1・D-191.2）の小さな決まり：確かめの文字・答えの形・通らなかった訳の番号・版の比べ。
//   確かめは PC ごとに 1 つ（DB の app.bridge_beat_probe・app.bridge_probe_ask・app.bridge_probe_result・app.bridge_take_gate）。
//   challenge は PC にだけ渡し、一覧・ログに出さない（D-130.2）
import { randomInt } from "node:crypto";
import { isKnown } from "@kaname/errors";
import { CODE_ALPHABET } from "./code.js";

/** 確かめに答えられる Bridge の版（K-1511 が BRIDGE_PROTOCOL を 6 にする）。仕事を渡す下限 BRIDGE_PROTOCOL_MIN（5）とは別 */
export const PROBE_PROTOCOL = 6;
/** 確かめを頼んでから答えを待つ秒（DB の関数の interval '180 seconds' と同じ値） */
export const PROBE_TTL_SEC = 180;
/** 確かめの文字の数（見分けにくい字を除いた英数字・接続コードと同じ字） */
export const CHALLENGE_LEN = 8;
/** 答えの欄の上限 */
const ANSWER_MAX = 40;
const CODE_MAX = 20;
const DETAIL_MAX = 500;
/** AI が確かめを返さない・答えが合わない */
export const PROBE_FAILED = "E-CONN-021";

/** 確かめの文字を 1 つ作る（8 けた・31 字の中から一様に） */
export function newChallenge(): string {
  let s = "";
  for (let i = 0; i < CHALLENGE_LEN; i++) s += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return s;
}

export interface ProbeResultInput {
  ok: boolean;
  answer: string | null;
  code: string | null;
  detail: string | null;
}
export type ProbeResultCheck = { ok: true; value: ProbeResultInput } | { ok: false; field: string; message: string };

const ALLOWED = new Set(["ok", "answer", "code", "detail"]);
const chars = (s: string): number => [...s].length;

/** 答えの形（strict）：ok は真偽・answer 40 字・code 20 字・detail は文字（制御文字を消して 500 字で切る）・ほかの欄は止める */
export function parseProbeResult(input: unknown): ProbeResultCheck {
  if (!input || typeof input !== "object" || Array.isArray(input))
    return { ok: false, field: "ok", message: "答えの形が違います" };
  const o = input as Record<string, unknown>;
  const extra = Object.keys(o).find((k) => !ALLOWED.has(k));
  if (extra !== undefined) return { ok: false, field: extra, message: "知らない欄です" };
  if (typeof o["ok"] !== "boolean") return { ok: false, field: "ok", message: "ok は真偽です" };
  const text = (k: "answer" | "code" | "detail"): string | null | false => {
    const v = o[k];
    if (v === undefined || v === null) return null;
    return typeof v === "string" ? v : false;
  };
  const answer = text("answer");
  if (answer === false || (answer !== null && chars(answer) > ANSWER_MAX))
    return { ok: false, field: "answer", message: `answer は ${ANSWER_MAX} 字までの文字です` };
  const code = text("code");
  if (code === false || (code !== null && chars(code) > CODE_MAX))
    return { ok: false, field: "code", message: `code は ${CODE_MAX} 字までの文字です` };
  const detail = text("detail");
  if (detail === false) return { ok: false, field: "detail", message: "detail は文字です" };
  const cleaned = detail === null ? null : [...detail.replace(/\p{Cc}/gu, "")].slice(0, DETAIL_MAX).join("");
  return { ok: true, value: { ok: o["ok"], answer, code, detail: cleaned } };
}

/** 通らなかった訳の番号：通った（ok で答えが合う）なら null。ok で合わない → E-CONN-021。ok false は目録に在る番号ならそのまま・無ければ E-CONN-021 */
export function probeCode(ok: boolean, answerMatches: boolean, code: string | null): string | null {
  if (ok) return answerMatches ? null : PROBE_FAILED;
  return code !== null && isKnown(code) ? code : PROBE_FAILED;
}

const SEMVER = /^(\d{1,9})\.(\d{1,9})\.(\d{1,9})(?:-[0-9A-Za-z.]{1,30})?$/;
const VERSION_MAX = 40;

/** 入れた版と配っている版を比べる（D-191.2）。形が違う・40 字より長い → broken。同じ数で後ろに -… が付いた物は old */
export function compareBridgeVersion(installed: string, latest: string): "same" | "old" | "newer" | "broken" {
  if (installed.length > VERSION_MAX) return "broken";
  const a = SEMVER.exec(installed);
  const b = SEMVER.exec(latest);
  if (!a || !b) return "broken";
  for (let i = 1; i <= 3; i++) {
    const x = Number(a[i]);
    const y = Number(b[i]);
    if (x < y) return "old";
    if (x > y) return "newer";
  }
  const aPre = installed.includes("-");
  const bPre = latest.includes("-");
  if (aPre && !bPre) return "old";
  if (!aPre && bPre) return "newer";
  return "same";
}
