// 運営：配るもの の仮の値（K-2011）。プランは今の運営の画面と同じ 無料 21・チーム 19・ビジネス 8（合わせて 48 のワークスペース）。
//   値段は仮（無料 ¥0・チーム ¥15,000・ビジネス ¥40,000）。使っている数は、配るプランのワークスペースの数を超えない
import type {
  CatalogDuty,
  CatalogPlan,
  CatalogRule,
  CatalogSkill,
  CatalogStaff,
  CatalogTemplate,
  OpsCatalogViewProps,
  PlanKey,
} from "./views";

const EVERY: readonly PlanKey[] = ["free", "team", "business"];
const PAID: readonly PlanKey[] = ["team", "business"];
const TOP: readonly PlanKey[] = ["business"];

const STAFF: readonly CatalogStaff[] = [
  {
    id: "sales",
    name: "営業社員",
    summary: "新しい案件の取り込み・アプローチ文の下書き",
    version: "v6 ・ 12/20",
    plans: EVERY,
    using: 41,
    stopped: 2,
    duties: 4,
  },
  {
    id: "account",
    name: "経理社員",
    summary: "請求書の作成・入金の照合（会計ソフトの正規の連携）",
    version: "v4 ・ 12/10",
    plans: EVERY,
    using: 38,
    stopped: 0,
    duties: 6,
  },
  {
    id: "cs",
    name: "CS社員",
    summary: "問い合わせの一次返信・近況のメール",
    version: "v2 ・ 11/20",
    plans: PAID,
    using: 12,
    stopped: 0,
    duties: 3,
  },
  {
    id: "office",
    name: "事務社員",
    summary: "日報のまとめ・名刺のデータ化",
    version: "v1 ・ 12/22（新しい）",
    plans: TOP,
    using: 3,
    stopped: 0,
    duties: 2,
  },
];

const DUTIES: readonly CatalogDuty[] = [
  { id: "d1", name: "発注ナビの新着を台帳に入れる", staff: "営業社員", version: "v3", plans: EVERY, using: 36 },
  { id: "d2", name: "納品が済んだ案件の請求書を作る", staff: "経理社員", version: "v2", plans: EVERY, using: 33 },
  { id: "d3", name: "入金を照合して台帳に書く", staff: "経理社員", version: "v2", plans: PAID, using: 18 },
  { id: "d4", name: "問い合わせに一次返信する", staff: "CS社員", version: "v1", plans: PAID, using: 12 },
];

const RULES: readonly CatalogRule[] = [
  { id: "r1", name: "CAPTCHA は突破しない", reason: "顧客のアカウントが止められるのを防ぐ", version: "v1" },
  { id: "r2", name: "銀行はブラウザで触らない", reason: "会計ソフトの正規の連携だけを使う", version: "v1" },
  {
    id: "r3",
    name: "規約で自動の操作を禁じるサービスは操作しない",
    reason: "サービス台帳で判定する",
    version: "v2（12/22 に 3 サービスを足した）",
    ledgerHref: "/ops/services",
  },
  { id: "r4", name: "ログイン情報を AI に渡さない", reason: "預かり先の番号だけを渡す", version: "v1" },
  {
    id: "r5",
    name: "外に出るものは承認を挟む",
    reason: "メール・請求書・投稿・外部の更新",
    version: "v1",
  },
];

const TEMPLATES: readonly CatalogTemplate[] = [
  { id: "t1", name: "請求書（税込・内訳あり）", use: "経理社員の下書き", version: "v3", plans: EVERY },
  { id: "t2", name: "アプローチ文（3 段落・実績 1 つ）", use: "営業社員の下書き", version: "v2", plans: PAID },
  { id: "t3", name: "受託開発（一人社長）の会社モデル", use: "最初のたたき台", version: "v4", plans: EVERY },
];

const SKILLS: readonly CatalogSkill[] = [
  {
    id: "k1",
    name: "営業目標（受託開発）",
    industry: "受託開発",
    decides: "件数・単価・工程（引合 → 提案 → 受注）・ふりかえりの観点",
    version: "v3",
    plans: PAID,
    using: 14,
  },
  {
    id: "k2",
    name: "営業目標（飲食）",
    industry: "飲食",
    decides: "来店・客単価・リピート・工程",
    version: "v1",
    plans: TOP,
    using: 3,
  },
  {
    id: "k3",
    name: "納期を守る（制作）",
    industry: "制作",
    decides: "納期・手戻り・レビューの指摘",
    version: "v2",
    plans: PAID,
    using: 9,
  },
];

const PLANS: readonly CatalogPlan[] = [
  {
    key: "free",
    price: "¥0",
    places: 21,
    people: "3 人まで",
    staff: "2 体まで",
    duties: "6 まで",
    runs: "20 回",
    gives: "営業社員・経理社員",
  },
  {
    key: "team",
    price: "¥15,000",
    places: 19,
    people: "10 人まで",
    staff: "5 体まで",
    duties: "20 まで",
    runs: "100 回",
    gives: "＋ CS社員・アプローチ文のテンプレ・目標スキル 2 つ",
  },
  {
    key: "business",
    price: "¥40,000",
    places: 8,
    people: "30 人まで",
    staff: "15 体まで",
    duties: "上限なし",
    runs: "500 回",
    gives: "＋ 事務社員・目標スキル 3 つ全部",
  },
];

export const OPS_CATALOG: OpsCatalogViewProps = {
  tab: "staff",
  staff: STAFF,
  duties: DUTIES,
  rules: RULES,
  templates: TEMPLATES,
  skills: SKILLS,
  plans: PLANS,
  planVersion: "v1 ・ 11/01",
  plansHref: "/ops/skills/plans",
};

/** 営業社員の新しい版を出す確かめ */
export const OPS_CATALOG_RELEASE: OpsCatalogViewProps = {
  ...OPS_CATALOG,
  release: { name: "営業社員", from: "v6", to: "v7", to_plans: "全部のプラン", using: 41 },
};

/** まだ何も配っていない：運営のルールとプランの定義だけが最初から在る */
export const OPS_CATALOG_EMPTY: OpsCatalogViewProps = {
  ...OPS_CATALOG,
  staff: [],
  duties: [],
  templates: [],
  skills: [],
  plans: PLANS.map((p) => ({ ...p, gives: "まだ無い" })),
};
