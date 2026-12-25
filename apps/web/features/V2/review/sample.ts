// ふりかえり /review の仮の値（K-2002）。顧客は ENGINE BASE・見ている人は 高本 聖斗（管理者）。2026 年 9/15 時点。
//   元の下絵 06_mockup/s_p4.py の 月次・四半期・繰り越し。数は表と読みでつじつまを合わせる。
import type { CarryReview, MonthlyReview, QuarterlyReview, ReviewViewProps } from "./views";

export const AI_NAME = "高本AI";

const MONTHLY: MonthlyReview = {
  title: "8月のふりかえり",
  writtenBy: "高本AIが書きました · 9/1",
  rows: [
    { key: "sales", goal: "売上（月）", target: "4,000,000", actual: "3,410,000", diff: "−590,000", tone: "danger" },
    { key: "orders", goal: "成約（月）", target: "3 件", actual: "1 件", diff: "−2", tone: "danger" },
    { key: "approach", goal: "アプローチ（月）", target: "38 件", actual: "41 件", diff: "+3", tone: "success" },
    {
      key: "repeat",
      goal: "既存客の追加受注",
      target: "800,000",
      actual: "1,060,000",
      diff: "+260,000",
      tone: "success",
    },
  ],
  readingTitle: "なぜ届かなかったか（高本AIの読み）",
  reading:
    "アプローチは目標を超えたのに成約が 1 件。数ではなく質の問題です。8月の提案 6 件のうち 4 件は発注ナビ経由で、成約率は 0%。紹介経由 2 件は 1 件成約。「アプローチ数を増やせば成約が増える」という仮説は、発注ナビでは効いていません。",
  factors: [
    {
      key: "volume",
      verdict: "効かなかった",
      tone: "danger",
      title: "発注ナビのアプローチ数を増やす",
      note: "41 件 → 成約 0。成約率の仮説 2.6% が発注ナビには当てはまらない",
    },
    {
      key: "mail",
      verdict: "効いた",
      tone: "success",
      title: "納品先への近況メール",
      note: "2 件送って 1 件が追加受注（1,060,000）",
    },
    {
      key: "proposal",
      verdict: "分からない",
      tone: "warning",
      title: "提案書の構成を変えた",
      note: "8月から。判断には母数が足りない",
    },
  ],
};

const QUARTERLY: QuarterlyReview = {
  title: "4〜6月のふりかえり",
  rows: [
    { key: "sales", goal: "売上", target: "10,000,000", actual: "9,840,000", rate: "98%" },
    { key: "orders", goal: "成約", target: "8 件", actual: "9 件", rate: "113%" },
  ],
  reading:
    "4〜6月はほぼ届きました（売上 98%・成約 113%）。効いたのは既存客のリピート（3 件）。7〜9月は新規の比率が上がっているので、同じやり方では届きません。",
};

const CARRY: CarryReview = {
  rows: [
    {
      key: "orders",
      goal: "受注（営業 10 件／四半期）",
      prev: "3 件（目標 3）",
      short: "0",
      next: "3 + 0 = 3 → 実績 1（9/15 時点）",
      rest: "4 + 2 = 6",
      outlook: "厳しい",
      tone: "warning",
    },
    {
      key: "leads",
      goal: "新規リード 60 件／月（AI営業社員）",
      prev: "52 件",
      short: "8",
      next: "60 + 8 = 68 → 41（9/15 時点）",
      rest: "60 + 27 = 87",
      outlook: "届かない",
      tone: "danger",
    },
    {
      key: "delivery",
      goal: "納期遵守 95%（受託開発）",
      prev: "100%",
      short: "—",
      next: "97%",
      rest: "—",
      outlook: "届く",
      tone: "success",
    },
  ],
  reading:
    "新規リードは 10 月に 87 件が要り、発注ナビの条件を絞った今の見込み（月 45 件）では届きません。会社の目標「受注 10 件」を 8 件に見直すか、リードの経路を 1 つ足すか。改訂の提案を出せます。",
  goalEditHref: "/goals/eg-orders/edit",
};

export const REVIEW: ReviewViewProps = {
  tab: "monthly",
  aiName: AI_NAME,
  monthly: MONTHLY,
  quarterly: QUARTERLY,
  carry: CARRY,
};

export const REPAIR_HREF = "/automations/sales-intake/repair";
