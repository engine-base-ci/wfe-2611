// やり取りの行と版の頁の「誰が」を、人・AI・自動の処理・知らない形に分けて名前と顔にする（K-1468）。純粋な関数。
//   口の答えの形は K-1462：人の行は Who・AI の行は Who に by "ai"（持ち主が無ければ null）・自動の処理は { by: "system" }。
//   やり取り（to-items.ts）と版の頁（features/F4/versions/use-versions.ts）は、どちらもこの 1 つを読む（写さない）。
import type { Who } from "./to-items";
import type { Person, Tone } from "./views";

/** 裏の処理（片付け・時間切れ）がした行の名前（answer=dfc2e6da006c・案 A） */
export const AUTO_NAME = "自動の処理";
/** 持ち主の分からない AI と、知らない形の actor の名前と顔の字 */
export const AI_NAME = "AI";
const AUTO_GLYPH = "自";
const AI_SUFFIX = "のAI";

/** 口の答えの actor（TimelineItem の actor だけがこの形。Who は composer・mention・message-menu が読むので変えない） */
export type Actor = Who | (Who & { by: "ai" }) | { by: "system" } | null;
/** 誰がの種類（版の頁の点の by_kind と同じ字・unknown は知らない形） */
export type ActorKind = "member" | "ai" | "system" | "unknown";

const TONES: readonly Tone[] = ["lavender", "indigo", "teal"];
const record = (v: unknown): Record<string, unknown> | null =>
  v !== null && typeof v === "object" ? (v as Record<string, unknown>) : null;

/** actor の中の人（人の行と、持ち主の在る AI の行）。自動の処理と知らない形は null */
export function whoOf(actor: unknown): Who | null {
  const r = record(actor);
  if (!r || typeof r["member_id"] !== "string" || typeof r["display_name"] !== "string") return null;
  if (r["by"] !== undefined && r["by"] !== "ai") return null;
  return actor as Who;
}

/** actor の種類（null は持ち主の分からない AI・形の違う物は unknown） */
export function actorKind(actor: unknown): ActorKind {
  if (actor === null) return "ai";
  const r = record(actor);
  if (!r) return "unknown";
  if (r["by"] === "system") return "system";
  if (r["by"] === "ai") return "ai";
  return r["by"] === undefined && whoOf(actor) ? "member" : "unknown";
}

/** 種類と持ち主の名前 → 誰がの名前（人は owner のまま・AI は「〈持ち主〉のAI」か「AI」・自動の処理・知らない形は「AI」） */
export function kindName(kind: ActorKind, owner: string | null): string {
  switch (kind) {
    case "member":
      return owner ?? "";
    case "ai":
      return owner ? `${owner}${AI_SUFFIX}` : AI_NAME;
    case "system":
      return AUTO_NAME;
    case "unknown":
      return AI_NAME;
  }
}

/** やり取りの行の名前と顔。nameOf は人の名前の出し方（書き込みの頭は正式な名前・ほかは呼ばれ方） */
export function actorView(actor: unknown, nameOf: (w: Who) => string): Person {
  const kind = actorKind(actor);
  const who = whoOf(actor);
  if (kind === "member" && who) {
    const sum = [...who.member_id].reduce((n, c) => n + c.charCodeAt(0), 0);
    const call = who.call_name ?? who.display_name;
    return { name: nameOf(who), initial: call.slice(0, 1), tone: TONES[sum % TONES.length] as Tone };
  }
  if (kind === "system") return { name: AUTO_NAME, initial: AUTO_GLYPH };
  return { name: kindName(kind, kind === "ai" && who ? nameOf(who) : null), initial: AI_NAME };
}
