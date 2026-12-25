// 運営：公開の審査 の仮の値（K-2011）。ワークスペースは運営のほかの画面の見本と同じ名前。日付は 2026 年 12 月。
//   金額の例（1 人工 25,000 円）は、匿名化で「例の値に置き換える」対象として残っている所の見本
import type { ApprovedRow, CheckTarget, OpsReviewViewProps, RejectedRow, WaitingRow } from "./views";

const WAITING: readonly WaitingRow[] = [
  {
    id: "w1",
    name: "建設業の見積テンプレ（人工の計算つき）",
    workspace: "山田工務店",
    workspaceHref: "/ops/tenants/yamada",
    kind: "テンプレ",
    anonymized: "残り 1 か所",
    anonymizedTone: "warning",
    at: "12/22",
  },
  {
    id: "w2",
    name: "問い合わせの一次返信（会計事務所）",
    workspace: "株式会社サクラ会計",
    workspaceHref: "/ops/tenants/sakura",
    kind: "担当業務",
    anonymized: "固有の名前 2 か所",
    anonymizedTone: "danger",
    at: "12/24",
  },
];

const AFTER: CheckTarget["after"] = [
  { k: "出どころ", v: "「山田工務店」ではなく「建設業の会社」と出る" },
  { k: "使う側", v: "運営が配るものと同じく「使う・使わない」を選ぶ。写して自分用にできる" },
  { k: "版", v: "公開した版で固定。出したワークスペースが直しても、自動では変わらない" },
  { k: "取り下げ", v: "出したワークスペースはいつでも取り下げられる（使っている側の写しは残る）" },
];

/** 4 つの観点のうち、金額の置き換えが 1 つ残っている */
const TARGET: CheckTarget = {
  id: "w1",
  name: "建設業の見積テンプレ（人工の計算つき）",
  workspace: "山田工務店",
  kind: "テンプレ",
  items: [
    { id: "c1", title: "会社名・人名・住所・電話が無い", note: "機械で 0 件。目で見ても 0 件", ok: true },
    {
      id: "c2",
      title: "金額・単価が例の値に置き換わっている",
      note: "「1 人工 25,000 円」が残っている。例の値への置き換えを頼む",
      ok: false,
    },
    { id: "c3", title: "顧客の名前・案件の名前が無い", note: "0 件", ok: true },
    {
      id: "c4",
      title: "運営のルールに反する手順が無い",
      note: "外に出す所は、承認を挟む形になっている",
      ok: true,
    },
  ],
  after: AFTER,
};

/** 出し直しで金額が例の値になり、4 つとも印が付いた */
const TARGET_READY: CheckTarget = {
  ...TARGET,
  items: TARGET.items.map((i) =>
    i.id === "c2" ? { ...i, note: "出し直しで「1 人工 ○○ 円」に置き換わった。0 件", ok: true } : i,
  ),
};

const APPROVED: readonly ApprovedRow[] = [
  {
    id: "p1",
    name: "受託開発（一人社長）の会社モデル",
    source: "受託開発の会社",
    kind: "テンプレ",
    using: 14,
    at: "10/01",
  },
  { id: "p2", name: "納品先への近況のメール", source: "受託開発の会社", kind: "担当業務", using: 6, at: "11/20" },
];

const REJECTED: readonly RejectedRow[] = [
  {
    id: "x1",
    name: "顧客リストの取り込みの手順",
    workspace: "北村デザイン事務所",
    reason: "顧客の名前と電話が本文に残っていた（置き換えを頼んだが、返事が無かった）",
    at: "11/30",
  },
];

export const OPS_REVIEW: OpsReviewViewProps = {
  tab: "waiting",
  waiting: WAITING,
  target: null,
  approved: APPROVED,
  rejected: REJECTED,
};

/** 1 件を開いて匿名化を確かめている（1 つ残っている） */
export const OPS_REVIEW_CHECK: OpsReviewViewProps = { ...OPS_REVIEW, tab: "check", target: TARGET };

/** 4 つとも印が付いた（承認して公開できる） */
export const OPS_REVIEW_READY: OpsReviewViewProps = { ...OPS_REVIEW, tab: "check", target: TARGET_READY };

/** 差し戻すときに頼む中身（小窓に書いた字） */
export const RETURN_MESSAGE = "本文の「1 人工 25,000 円」を、例の値（○○ 円）に置き換えて出し直してください。";

/** 審査に出たものがまだ 1 つも無い */
export const OPS_REVIEW_EMPTY: OpsReviewViewProps = { ...OPS_REVIEW, waiting: [], approved: [], rejected: [] };
