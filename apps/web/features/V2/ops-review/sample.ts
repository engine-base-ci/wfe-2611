// 運営：公開の審査 の仮の値（K-2011）。ワークスペースは運営のほかの画面の見本と同じ名前。日付は 2026 年 12 月。
//   金額の例（1 人工 25,000 円）は、匿名化で「例の値に置き換える」対象として残っている所の見本。
//   つじつま：一覧 5 行（審査待ち 2・承認した 2・却下した 1）。選んだ 1 件は一覧の行と同じ名前・日付
import type { CheckTarget, OpsReviewViewProps, ReviewRow } from "./views";

const HERE = "/dev/mock/v2/v2-ops-review";

const ROWS: readonly ReviewRow[] = [
  {
    id: "w1",
    name: "建設業の見積テンプレ（人工の計算つき）",
    status: "waiting",
    href: `${HERE}?state=check`,
    workspace: "山田工務店",
    workspaceHref: "/ops/tenants/yamada",
    kind: "テンプレ",
    result: "残り 1 か所",
    resultTone: "warning",
    at: "12/22",
  },
  {
    id: "w2",
    name: "問い合わせの一次返信（会計事務所）",
    status: "waiting",
    href: `${HERE}?state=check`,
    workspace: "株式会社サクラ会計",
    workspaceHref: "/ops/tenants/sakura",
    kind: "担当業務",
    result: "固有の名前 2 か所",
    resultTone: "danger",
    at: "12/24",
  },
  {
    id: "p1",
    name: "受託開発（一人社長）の会社モデル",
    status: "approved",
    href: `${HERE}?state=approved`,
    workspace: "受託開発の会社",
    kind: "テンプレ",
    result: "使っているワークスペース 14",
    at: "10/01",
  },
  {
    id: "p2",
    name: "納品先への近況のメール",
    status: "approved",
    href: `${HERE}?state=approved`,
    workspace: "受託開発の会社",
    kind: "担当業務",
    result: "使っているワークスペース 6",
    at: "11/20",
  },
  {
    id: "x1",
    name: "顧客リストの取り込みの手順",
    status: "rejected",
    href: `${HERE}?state=rejected`,
    workspace: "北村デザイン事務所",
    workspaceHref: "/ops/tenants/kitamura",
    kind: "担当業務",
    result: "顧客の名前と電話が残っていた",
    at: "11/30",
  },
];

const AFTER: NonNullable<CheckTarget["after"]> = [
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
  status: "waiting",
  tags: [
    { label: "テンプレ", tone: "neutral" },
    { label: "審査待ち", tone: "warning" },
    { label: "残り 1 か所", tone: "warning" },
  ],
  ask: "金額の置き換えが 1 か所残っています。置き換えを頼んで差し戻すか、目で確かめて印を付けます。",
  facts: [
    { k: "出したワークスペース", v: "山田工務店", href: "/ops/tenants/yamada" },
    { k: "種類", v: "テンプレ" },
    { k: "出した日", v: "12/22" },
    { k: "機械が見た結果", v: "残り 1 か所（金額）" },
  ],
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
  log: [
    { at: "12/22 10:05", who: "山田工務店", what: "公開すると決めて出した" },
    { at: "12/22 10:05", who: "自動", what: "匿名化を見た（残り 1 か所）" },
    { at: "いま", who: "運営", what: "匿名化を確かめる", mark: "now" },
    { at: "この後", who: "山田工務店", what: "結果が届く", mark: "wait" },
  ],
};

/** 出し直しで金額が例の値になり、4 つとも印が付いた */
const TARGET_READY: CheckTarget = {
  ...TARGET,
  tags: [
    { label: "テンプレ", tone: "neutral" },
    { label: "審査待ち", tone: "warning" },
    { label: "匿名化 済み", tone: "success" },
  ],
  ask: "4 つの観点に全部印が付きました。承認して公開できます。",
  facts: TARGET.facts.map((f) => (f.k === "機械が見た結果" ? { ...f, v: "0 件（出し直しの後）" } : f)),
  items: (TARGET.items ?? []).map((i) =>
    i.id === "c2" ? { ...i, note: "出し直しで「1 人工 ○○ 円」に置き換わった。0 件", ok: true } : i,
  ),
  log: [
    { at: "12/22 10:05", who: "山田工務店", what: "公開すると決めて出した" },
    { at: "12/23 09:30", who: "運営", what: "置き換えを頼んで差し戻した", mark: "back" },
    { at: "12/24 14:10", who: "山田工務店", what: "金額を例の値にして出し直した" },
    { at: "いま", who: "運営", what: "承認して公開する", mark: "now" },
  ],
};

/** 承認して公開したもの（出どころは匿名） */
const TARGET_APPROVED: CheckTarget = {
  id: "p1",
  name: "受託開発（一人社長）の会社モデル",
  workspace: "受託開発の会社",
  status: "approved",
  tags: [
    { label: "テンプレ", tone: "neutral" },
    { label: "承認した", tone: "success" },
  ],
  ask: "公開済みです。ここで決めることはありません。出どころは匿名で出ています。",
  facts: [
    { k: "出どころ（匿名）", v: "受託開発の会社" },
    { k: "種類", v: "テンプレ" },
    { k: "公開した日", v: "10/01" },
    { k: "使っているワークスペース", v: "14" },
  ],
  log: [
    { at: "9/28", who: "出したワークスペース", what: "公開すると決めて出した" },
    { at: "9/28", who: "自動", what: "匿名化を見た（0 件）" },
    { at: "10/01", who: "運営", what: "承認して公開した" },
  ],
};

/** 却下したもの（理由つき） */
const TARGET_REJECTED: CheckTarget = {
  id: "x1",
  name: "顧客リストの取り込みの手順",
  workspace: "北村デザイン事務所",
  status: "rejected",
  tags: [
    { label: "担当業務", tone: "neutral" },
    { label: "却下した", tone: "neutral" },
  ],
  ask: "却下済みです。出したワークスペースが直して出し直すと、また審査待ちに入ります。",
  facts: [
    { k: "出したワークスペース", v: "北村デザイン事務所", href: "/ops/tenants/kitamura" },
    { k: "種類", v: "担当業務" },
    { k: "却下した日", v: "11/30" },
  ],
  reason: "顧客の名前と電話が本文に残っていた（置き換えを頼んだが、返事が無かった）",
  log: [
    { at: "11/18", who: "北村デザイン事務所", what: "公開すると決めて出した" },
    { at: "11/19", who: "運営", what: "置き換えを頼んで差し戻した", mark: "back" },
    { at: "11/30", who: "運営", what: "返事が無く却下した", mark: "back" },
  ],
};

/** 審査待ちの 1 件目を選んでいる（広い幅は一覧と中身が並ぶ・狭い幅は一覧） */
export const OPS_REVIEW: OpsReviewViewProps = {
  tab: "waiting",
  rows: ROWS,
  target: TARGET,
  mview: "list",
  backHref: HERE,
};

/** 1 件を開いて匿名化を確かめている（1 つ残っている・狭い幅は中身） */
export const OPS_REVIEW_CHECK: OpsReviewViewProps = { ...OPS_REVIEW, mview: "detail" };

/** 4 つとも印が付いた（承認して公開できる） */
export const OPS_REVIEW_READY: OpsReviewViewProps = { ...OPS_REVIEW_CHECK, target: TARGET_READY };

/** 承認したものの 1 件を選んでいる */
export const OPS_REVIEW_APPROVED: OpsReviewViewProps = { ...OPS_REVIEW, tab: "approved", target: TARGET_APPROVED };

/** 却下したものの 1 件を選んでいる */
export const OPS_REVIEW_REJECTED: OpsReviewViewProps = { ...OPS_REVIEW, tab: "rejected", target: TARGET_REJECTED };

/** 差し戻すときに頼む中身（小窓に書いた字） */
export const RETURN_MESSAGE = "本文の「1 人工 25,000 円」を、例の値（○○ 円）に置き換えて出し直してください。";

/** 審査に出たものがまだ 1 つも無い */
export const OPS_REVIEW_EMPTY: OpsReviewViewProps = { ...OPS_REVIEW, rows: [], target: null };
