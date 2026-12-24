// チケットの設定「優先度」の形（K-1426・口は K-1422 の listTicketPriorities と K-1423 の書く口 4 本）：
//   口の答え → 部品の値（PriorityRow）・保存の差分・名前の確かめ。並べ替えの全部の id は共通の moveRow（stages-shape.ts）。
//   画面の外の純粋な関数（@/ を読まない・元の値を変えない）
import type { TicketPrioritySetting } from "@kaname/contracts";
import { TONE_KEYS, nameProblem, trimName, type ToneKey } from "./kinds-shape";

/** 名前の上限（口 K-1423 と同じ 20 字） */
export const PRIORITY_NAME_MAX = 20;
/** 段の数の上限（口 K-1423 の E-PRI-002 と同じ） */
export const PRIORITY_MAX = 8;

/** 優先度の色（見分けの色 8 つ ＋ 赤・灰） */
export type PriorityTone = ToneKey | "danger" | "neutral";
/** 優先度の印（components/k の chip.tsx の PriorityDir と同じ 4 つ） */
export type PriorityDir = "up2" | "up" | "flat" | "down";

const PRIORITY_TONE_KEYS: readonly string[] = ["danger", ...TONE_KEYS, "neutral"];
const DIR_KEYS: readonly string[] = ["up2", "up", "flat", "down"];

/** 口の答えの 1 件（契約の生成型 TicketPrioritySetting・鍵 9・口 K-1422 と同じ型）。ticket_count は edit の権限の人だけ数・無ければ null */
export type PriorityAnswer = Required<TicketPrioritySetting>;

export interface PriorityRow {
  id: string;
  name: string;
  tone: PriorityTone;
  dir: PriorityDir;
  /** この段にするとき理由を書かせる */
  reasonRequired: boolean;
  /** 新しいチケットの既定の段 */
  isDefault?: boolean;
  /** この段を使っているチケットの数 */
  used: number;
}

/** 直す・足すで入れている値 */
export interface PriorityDraft {
  name: string;
  tone: PriorityTone;
  dir: PriorityDir;
  reasonRequired: boolean;
}

/** 直すの体（変えた欄だけ） */
export interface PriorityPatch {
  name?: string;
  color_key?: PriorityTone;
  dir?: PriorityDir;
  reason_required?: boolean;
}

/** 新しい段の初めの値（色は藍・印は横・理由は必須でない） */
export const NEW_PRIORITY: PriorityDraft = { name: "", tone: "indigo", dir: "flat", reasonRequired: false };

/** 口が返す今の鍵 → この画面の色の選びの鍵（K-1620：口は danger・neutral を red・gray にして返す。
 *  色の選びを 16 色に替える K-1625 まで、この画面は前の 2 つの名前で選ばせ、送った名前は口が今の鍵にして保存する） */
const FROM_NOW_KEY: Readonly<Record<string, PriorityTone>> = { red: "danger", gray: "neutral" };
export const priorityToneOf = (key: string | null | undefined): PriorityTone => {
  const k = key ? (FROM_NOW_KEY[key] ?? key) : key;
  return k && PRIORITY_TONE_KEYS.includes(k) ? (k as PriorityTone) : "neutral";
};
export const priorityDirOf = (dir: string | null | undefined): PriorityDir =>
  dir && DIR_KEYS.includes(dir) ? (dir as PriorityDir) : "flat";

/** 一覧の行（position の昇順） */
export function shapePriorities(answer: readonly PriorityAnswer[]): PriorityRow[] {
  return [...answer]
    .sort((a, b) => a.position - b.position)
    .map((p) => ({
      id: p.id,
      name: p.name,
      tone: priorityToneOf(p.color_key),
      dir: priorityDirOf(p.dir),
      reasonRequired: p.reason_required,
      ...(p.is_default ? { isDefault: true } : {}),
      used: p.ticket_count ?? 0,
    }));
}

export const priorityDraftOf = (p: PriorityAnswer): PriorityDraft => ({
  name: p.name,
  tone: priorityToneOf(p.color_key),
  dir: priorityDirOf(p.dir),
  reasonRequired: p.reason_required,
});

/** 直すの体（変えた欄だけ。名前は前後の空白〔全角も〕を落として比べる・既定の段は reason_required を入れない） */
export function priorityPatch(base: PriorityAnswer, draft: PriorityDraft): PriorityPatch {
  const name = trimName(draft.name);
  return {
    ...(name !== trimName(base.name) ? { name } : {}),
    ...(draft.tone !== priorityToneOf(base.color_key) ? { color_key: draft.tone } : {}),
    ...(draft.dir !== priorityDirOf(base.dir) ? { dir: draft.dir } : {}),
    ...(!base.is_default && draft.reasonRequired !== base.reason_required
      ? { reason_required: draft.reasonRequired }
      : {}),
  };
}

export const priorityProblem = (name: string): string | null => nameProblem(name, PRIORITY_NAME_MAX);

/** 消す小窓の移す先の初め（既定の段 → 消す段でない先頭） */
export function moveToOf(rows: readonly PriorityRow[], targetId: string): string | null {
  const others = rows.filter((r) => r.id !== targetId);
  return (others.find((r) => r.isDefault) ?? others[0])?.id ?? null;
}
