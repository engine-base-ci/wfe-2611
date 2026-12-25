// チケットの設定「マイルストーン」の形（K-1493・読む口 K-1490・書く口 K-1491）：口 listTicketMilestones の答え → 部品の値（MilestoneRow）・保存の差分・
//   入れた値の誤り・使っているマイルストーンを消すときの出し分け。画面の外の純粋な関数（@/ を読まない・元の値を変えない・単体の試験 k1493-milestones-shape.test.ts が見る）
import type { TicketMilestoneSetting } from "@kaname/contracts";
import { colorOf, type ColorKey } from "../../../components/k/color-of";
import { nameProblem, trimName } from "./kinds-shape";

/** 名前の上限（口 K-1491 と同じ 40 字） */
export const MILESTONE_NAME_MAX = 40;
/** 説明の上限（口 K-1491 と同じ 500 字・コードポイント） */
export const MILESTONE_DESC_MAX = 500;
/** 1 社のマイルストーンの上限（D-128.210） */
export const MILESTONE_LIMIT = 200;

/** 口の答えの 1 件（契約の生成型 TicketMilestoneSetting・鍵 6・口 K-1490 と同じ型） */
export type MilestoneAnswer = Required<TicketMilestoneSetting>;

export interface MilestoneRow {
  id: string;
  name: string;
  /** 期日（YYYY-MM-DD） */
  due: string;
  /** 顔に出す期日（MM/DD） */
  dueMmdd: string;
  /** 説明（無ければ空の字） */
  description: string;
  /** 色の鍵（保存されている color_key を colorOf に通した物・K-1626） */
  tone: ColorKey;
  /** このマイルストーンを使っているチケットの数 */
  used: number;
}

export interface MilestoneDraft {
  name: string;
  /** 期日（YYYY-MM-DD・選んでいなければ空の字） */
  due: string;
  description: string;
  /** 選び直した色（選ぶまでは持たない＝保存されている色のまま・K-1626） */
  tone?: ColorKey;
}

export interface MilestonePatch {
  name?: string;
  due_on?: string;
  description?: string | null;
  color_key?: ColorKey;
}

export type MilestoneProblems = Partial<Record<keyof MilestoneDraft, string>>;

export type DeleteHow = "move" | "clear";

export interface DeletePlan {
  used: number;
  /** 「別のマイルストーンに移す」を押せるか（ほかにマイルストーンがある） */
  canMove: boolean;
  /** 選んでいる消し方（使っていなければ null） */
  how: DeleteHow | null;
  /** 移す先（移すときだけ・初めは消すマイルストーンを除いた並びの先頭） */
  moveTo: string | null;
  label: string;
}

export const mmdd = (ymd: string): string => `${ymd.slice(5, 7)}/${ymd.slice(8, 10)}`;

/** 一覧の行（position の昇順・同じなら id の順） */
export function shapeMilestones(answer: readonly MilestoneAnswer[]): MilestoneRow[] {
  return [...answer]
    .sort((a, b) => a.position - b.position || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map((m) => ({
      id: m.id,
      name: m.name,
      due: m.due_on,
      dueMmdd: mmdd(m.due_on),
      description: m.description ?? "",
      tone: colorOf(m),
      used: m.ticket_count ?? 0,
    }));
}

export const milestoneDraftOf = (r: Pick<MilestoneRow, "name" | "due" | "description">): MilestoneDraft => ({
  name: r.name,
  due: r.due,
  description: r.description,
});

/** 保存の体（変えた欄だけ。名前と説明は前後の空白〔半角・全角・タブ・改行〕を落として比べ、落とした字を送る。説明は落として空なら null）。
 *  色は、選び直した鍵を savedColorKey（保存されている color_key そのもの）と比べて、違うときだけ送る（K-1626） */
export function milestonePatch(
  base: MilestoneDraft,
  draft: MilestoneDraft,
  savedColorKey?: string | null,
): MilestonePatch {
  const name = trimName(draft.name);
  const desc = trimName(draft.description);
  return {
    ...(name !== trimName(base.name) ? { name } : {}),
    ...(draft.due !== base.due ? { due_on: draft.due } : {}),
    ...(desc !== trimName(base.description) ? { description: desc === "" ? null : desc } : {}),
    ...(draft.tone !== undefined && draft.tone !== savedColorKey ? { color_key: draft.tone } : {}),
  };
}

/** 入れた値の誤り（誤りの無い欄は持たない） */
export function milestoneProblems(draft: MilestoneDraft): MilestoneProblems {
  const name = nameProblem(draft.name, MILESTONE_NAME_MAX);
  const long = Array.from(trimName(draft.description)).length > MILESTONE_DESC_MAX;
  return {
    ...(name ? { name } : {}),
    ...(draft.due === "" ? { due: "期日を選んでください" } : {}),
    ...(long ? { description: `説明は ${MILESTONE_DESC_MAX} 字までです` } : {}),
  };
}

/** 消す小窓の出し分け：使っていない → 確かめだけ・使っている → 移すか外すか（ほかが無ければ外すだけ） */
export function deletePlan(rows: readonly MilestoneRow[], id: string, how?: DeleteHow): DeletePlan {
  const used = rows.find((r) => r.id === id)?.used ?? 0;
  const others = rows.filter((r) => r.id !== id);
  if (used === 0) return { used: 0, canMove: false, how: null, moveTo: null, label: "消す" };
  const canMove = others.length > 0;
  const chosen: DeleteHow = canMove ? (how ?? "move") : "clear";
  return chosen === "move"
    ? { used, canMove, how: "move", moveTo: others[0]!.id, label: `${used} 件を移して消す` }
    : { used, canMove, how: "clear", moveTo: null, label: `${used} 件のマイルストーンを外して消す` };
}
