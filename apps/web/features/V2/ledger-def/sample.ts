// 台帳の形 /settings/ledgers の仮の値（K-2004）。会社は ENGINE BASE。
//   つじつま：台帳「案件」は 6 件・「請求」は 3 件（台帳の画面 records/sample.ts と同じ数）・段階 7 つ・項目 7 つ。
import { DEAL_STAGES } from "@/features/V2/records/sample";
import type { LedgerDefViewProps } from "./views";

export const LEDGER_DEF: LedgerDefViewProps = {
  ledgers: [
    { id: "deals", name: "案件", count: 6 },
    { id: "invoices", name: "請求", count: 3 },
  ],
  current: "deals",
  stages: DEAL_STAGES,
  fields: [
    { id: "name", name: "案件名", type: "文字", required: true },
    { id: "customer", name: "顧客", type: "文字", required: true },
    { id: "amount", name: "金額", type: "金額（円）", required: true },
    { id: "deposit", name: "着手金", type: "金額（円）", required: false },
    { id: "chance", name: "確度", type: "割合（%）", required: false },
    { id: "source", name: "出どころ", type: "選択（紹介／問い合わせ／既存のお客様）", required: false },
    { id: "owner", name: "担当", type: "メンバー", required: true },
  ],
  advice: {
    ai: "高本AI",
    text: "「確度」を足すなら、過去の 6 件は私が提案書の内容から埋めておきます。合っているかは台帳で直せます。",
  },
};

/** 台帳が 1 つも無い会社 */
export const EMPTY: LedgerDefViewProps = { ledgers: [], stages: [], fields: [] };

export const REPAIR_HREF = "/automations/auto-01/repair";
