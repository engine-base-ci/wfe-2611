// 台帳 /records の仮の値（K-2004）。会社は ENGINE BASE・見ている人は 高本 聖斗（R2）。取引先の名前は作り物。
//   つじつま：案件 6 件・金額の合計 9,476,000 円（金額が未定の 1 件を除く）・止まっている 2 件・高本の担当 4 件・佐藤の担当 2 件。
import type { RecordsRow, RecordsStage, RecordsViewProps } from "./views";

const TAKAMOTO = { id: "taka", name: "高本 聖斗" };
const SATO = { id: "sato", name: "佐藤 花子" };

/** 台帳「案件」の段階（台帳の形で決めた並びと色。台帳の形の画面 ledger-def/sample.ts も同じ物を読む） */
export const DEAL_STAGES: readonly RecordsStage[] = [
  { name: "引合", color: "gray" },
  { name: "提案", color: "indigo" },
  { name: "受注", color: "blue" },
  { name: "制作中", color: "violet" },
  { name: "納品", color: "teal" },
  { name: "請求", color: "orange" },
  { name: "入金", color: "green", done: true },
];

const DEALS: readonly RecordsRow[] = [
  {
    id: "deal-minato",
    title: "みなと食品 画像編集サービス",
    sub: "株式会社みなと食品",
    stage: "提案",
    owner: TAKAMOTO,
    amount: "3,300,000",
    stuckDays: 7,
    mine: true,
    cells: { amount: "3,300,000" },
  },
  {
    id: "deal-aoba",
    title: "あおば商店 オンライン抽選",
    sub: "あおば商店",
    stage: "受注",
    owner: TAKAMOTO,
    amount: "1,826,000",
    mine: true,
    cells: { amount: "1,826,000" },
  },
  {
    id: "deal-kitayama",
    title: "北山大学 画像解析",
    sub: "北山大学",
    stage: "制作中",
    owner: TAKAMOTO,
    amount: "2,670,000",
    mine: true,
    cells: { amount: "2,670,000" },
  },
  {
    id: "deal-hikari",
    title: "ひかり亭 テーブル注文",
    sub: "ひかり亭",
    stage: "引合",
    owner: TAKAMOTO,
    mine: true,
    cells: {},
  },
  {
    id: "deal-sakura",
    title: "さくら工務店 コーポレートサイト",
    sub: "さくら工務店",
    stage: "制作中",
    owner: SATO,
    amount: "480,000",
    cells: { amount: "480,000" },
  },
  {
    id: "deal-towa",
    title: "東和商事 業務システム",
    sub: "東和商事",
    stage: "提案",
    owner: SATO,
    amount: "1,200,000",
    stuckDays: 12,
    cells: { amount: "1,200,000" },
  },
];

/** R1・R2：案件の台帳（カンバンが最初） */
export const RECORDS: RecordsViewProps = {
  ledgerName: "案件",
  summary: "6 件・見込みの合計 9,476,000 円",
  stages: DEAL_STAGES,
  columns: [
    { key: "amount", label: "金額", num: true },
    { key: "owner", label: "担当" },
  ],
  rows: DEALS,
  layouts: ["board", "list"],
  filters: ["all", "stuck", "mine"],
  showStuck: true,
  canEdit: true,
  canSwitch: true,
  stuckAdvice: {
    ai: "高本AI",
    text: "東和商事は佐藤さんの提案が 12 日止まっています。先方の担当者が変わったと問い合わせに出ていました。佐藤さんに、新しい担当者あての再提案を配りますか？",
  },
};

/** 別の台帳：請求（形が違うだけで同じ画面） */
export const INVOICES: RecordsViewProps = {
  ledgerName: "請求",
  summary: "3 件・入金待ち 3,161,000 円",
  stages: [
    { name: "送付済", color: "blue" },
    { name: "入金待ち", color: "orange" },
    { name: "入金", color: "green", done: true },
  ],
  columns: [
    { key: "deal", label: "案件" },
    { key: "amount", label: "金額", num: true },
    { key: "due", label: "期日", num: true },
  ],
  rows: [
    {
      id: "inv-0027",
      title: "INV-0027",
      stage: "送付済",
      cells: { deal: "あおば商店 オンライン抽選", amount: "1,826,000", due: "10/31" },
    },
    {
      id: "inv-0026",
      title: "INV-0026",
      stage: "入金待ち",
      cells: { deal: "北山大学 画像解析（中間）", amount: "1,335,000", due: "9/30" },
    },
    {
      id: "inv-0025",
      title: "INV-0025",
      stage: "入金",
      cells: { deal: "さくら工務店 コーポレートサイト", amount: "480,000", due: "9/5" },
    },
  ],
  layouts: ["list"],
  filters: [],
  showStuck: false,
  canEdit: true,
  canSwitch: true,
  footNote: "台帳ごとに画面は作りません。形（項目・段階）が違うだけで、同じ画面です。",
};

/** R3：自分の担当だけ（佐藤 花子が見た形） */
export const MEMBER: RecordsViewProps = {
  ...RECORDS,
  summary: "あなたの担当 2 件",
  columns: [{ key: "amount", label: "金額", num: true }],
  rows: DEALS.filter((r) => r.owner?.id === SATO.id),
  layouts: ["list"],
  filters: [],
  canEdit: false,
  canSwitch: false,
};

/** R4：渡された範囲だけ・閲覧のみ・金額は出ない */
export const GUEST: RecordsViewProps = {
  ledgerName: "案件",
  summary: "共有された 2 件",
  stages: DEAL_STAGES,
  columns: [
    { key: "next", label: "次の予定" },
    { key: "updated", label: "更新", num: true },
  ],
  rows: [
    {
      id: "deal-minato",
      title: "みなと食品 画像編集サービス",
      stage: "提案",
      cells: { next: "9/18 提案書を出す", updated: "9/15" },
    },
    {
      id: "deal-aoba",
      title: "あおば商店 オンライン抽選",
      stage: "制作中",
      cells: { next: "9/30 試しの版を公開", updated: "9/14" },
    },
  ],
  layouts: ["list"],
  filters: [],
  showStuck: false,
  canEdit: false,
  canSwitch: false,
  readOnly: { note: "渡された範囲だけが見えます。見える範囲は会社の権限者が決めています。質問は担当者へ。" },
};

/** 0 件（まだ 1 件も入っていない会社） */
export const EMPTY: RecordsViewProps = {
  ...RECORDS,
  summary: "0 件",
  rows: [],
  empty: {
    title: "まだ案件がありません",
    text: "案件・請求・問い合わせを工程のカンバンか一覧で見て、止まっているものを見つける画面です。最初の 1 件が入るとここに並びます。",
  },
};

export const REPAIR_HREF = "/automations/auto-01/repair";
