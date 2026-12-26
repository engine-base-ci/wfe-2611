// 配るもの › プラン の［プランを足す］（K-1935・D-192.18）の形：小窓の値 → 口の体（proposeOpsPlanAdd）、
//   新しいプランの案（listPlanProposals の 1 行のうち from_version が null の物）→ プランの頁の箱・決める頁の字。
//   画面の外の純粋な関数（@/ を読まない・単体の試験 k1935-plan-add-shape.test.ts）。値の範囲は契約（05_flow/screen_api.d/K-1935.py）と同じ字
import { familyName, jstStamp, trialText, yen, type PlanProposal } from "./plans-shape";

export const ADD_NAME_MAX = 40;
export const ADD_PRICE_MAX = 10_000_000;
export const ADD_MEMBERS_MAX = 10_000;
export const ADD_TRIAL_MAX = 365;
export const ADD_REASON_MAX = 1000;
/** 決める口に送る文（新しいプランには顧客が居ないので、お知らせは出ない。口の欄は必須なので決まった字を送る） */
export const ADD_NOTICE = "新しいプランを出しました";

/** 小窓の欄（字のまま持つ） */
export interface PlanAddForm {
  name: string;
  price: string;
  members: string;
  trial: string;
  base: string;
  reason: string;
}
export type PlanAddField = keyof PlanAddForm;
export interface PlanAddBody {
  name: string;
  price_monthly: number;
  member_limit: number;
  trial_days: number;
  base_plan_key: string;
  reason: string;
}

/** 始めの値。元にするプランは渡した鍵（無ければ空＝選ぶまで送れない） */
export const emptyAddForm = (base = ""): PlanAddForm => ({
  name: "",
  price: "",
  members: "",
  trial: "0",
  base,
  reason: "",
});

/** 半角の数字だけの整数（空・小数・負・全角は null） */
const intOf = (s: string): number | null => (/^\d{1,9}$/.test(s.trim()) ? Number(s.trim()) : null);

/** 欄の誤りの字（無ければ空の箱） */
export function addErrors(f: PlanAddForm): Partial<Record<PlanAddField, string>> {
  const e: Partial<Record<PlanAddField, string>> = {};
  const name = f.name.trim();
  if (name === "") e.name = "名前を入れてください";
  else if ([...name].length > ADD_NAME_MAX) e.name = `名前は ${ADD_NAME_MAX} 字までです`;
  const price = intOf(f.price);
  if (price === null || price > ADD_PRICE_MAX) e.price = "0 〜 10,000,000 の整数で入れてください";
  const members = intOf(f.members);
  if (members === null || members < 1 || members > ADD_MEMBERS_MAX) e.members = "1 〜 10,000 の整数で入れてください";
  const trial = intOf(f.trial);
  if (trial === null || trial > ADD_TRIAL_MAX) e.trial = "0 〜 365 の整数で入れてください";
  if (f.base === "") e.base = "元にするプランを選んでください";
  const reason = f.reason.trim();
  if (reason === "") e.reason = "理由を入れてください";
  else if ([...reason].length > ADD_REASON_MAX) e.reason = `理由は ${ADD_REASON_MAX} 字までです`;
  return e;
}

/** 小窓の値 → 口の体。誤りがあれば null（名前と理由は前後の空白を落とす） */
export function addBody(f: PlanAddForm): PlanAddBody | null {
  if (Object.keys(addErrors(f)).length > 0) return null;
  return {
    name: f.name.trim(),
    price_monthly: Number(f.price.trim()),
    member_limit: Number(f.members.trim()),
    trial_days: Number(f.trial.trim()),
    base_plan_key: f.base,
    reason: f.reason.trim(),
  };
}

/** 新しいプランの案か（今あるプランの値段の案は from_version がいつも入る） */
export const isAddProposal = (p: Pick<PlanProposal, "from_version">): boolean =>
  (p.from_version as number | null) === null;

interface AddChanges {
  price: number;
  members: number;
  trial: number;
  base: string;
}
const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);
/** 新しいプランの案の中身（changes から読む。無い欄は 0・空） */
export function addChanges(p: Pick<PlanProposal, "changes">): AddChanges {
  const c = p.changes as Record<string, unknown>;
  const base = c["base_plan_name"] ?? c["base_plan_key"];
  return {
    price: num(c["price_monthly"]),
    members: num(c["member_limit"]),
    trial: num(c["trial_days"]),
    base: typeof base === "string" ? base : "",
  };
}
const priceText = (n: number): string => (n === 0 ? yen(0) : `${yen(n)} ／月・税別`);

export interface PlanAddBox {
  id: string;
  name: string;
  /** 値段 ・ 人数 ・ お試し ・ 元にするプラン */
  facts: string;
  /** だれが・いつ出したか */
  by: string;
}
/** プランの頁の「新しいプランの案」の箱（待っている案だけを渡す） */
export function addBox(p: PlanProposal): PlanAddBox {
  const c = addChanges(p);
  return {
    id: p.id,
    name: p.plan_name,
    facts: [
      priceText(c.price),
      `${c.members} 人まで`,
      `お試し ${trialText(c.trial)}`,
      ...(c.base ? [`使えるものは${c.base}と同じ`] : []),
    ].join(" ・ "),
    by: `${familyName(p.proposer.name)} が ${jstStamp(p.submitted_at ?? p.created_at)} に出した ・ 決める人を待っている`,
  };
}
/** 待っている新しいプランの案だけ（新しい順はそのまま） */
export const waitingAdds = (list: readonly PlanProposal[]): PlanProposal[] =>
  list.filter((p) => isAddProposal(p) && p.state === "waiting");

/** 決める頁の見出し */
export const addTitle = (p: Pick<PlanProposal, "plan_name">): string => `新しいプラン「${p.plan_name}」の案`;
/** 決める頁の「変わること」の行（前の値が無いので、足す中身をそのまま並べる） */
export function addFacts(p: PlanProposal): (readonly [string, string])[] {
  const c = addChanges(p);
  return [
    ["名前", p.plan_name],
    ["値段（月・税別）", yen(c.price)],
    ["人数", `${c.members} 人まで`],
    ["無料期間", trialText(c.trial)],
    ["使えるもの", c.base ? `${c.base}と同じ` : "—"],
  ];
}
/** 決めると起きること */
export function addSteps(p: PlanProposal): string[] {
  const c = addChanges(p);
  return [
    `プラン「${p.plan_name}」v1 ができる（${priceText(c.price)}・${c.members} 人まで）`,
    "いまの顧客は居ないので、お知らせは出ない",
    `決めたらすぐ、運営のプランの一覧と、顧客の「プランを変える」に${p.plan_name}が出る`,
  ];
}
