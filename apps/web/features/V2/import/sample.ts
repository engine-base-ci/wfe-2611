// 取り込み /import の仮の値（K-2005）。顧客は ENGINE BASE・見ている人は 高本 聖斗
import type { ImportFinding, ImportViewProps } from "./views";

const KINDS: ImportViewProps["kinds"] = [
  { from: "顧客リスト（CSV・Excel）", to: "台帳の下書き" },
  { from: "過去の請求書・提案書（PDF・Word）", to: "書式（ひな形）の案" },
  { from: "画面のスクリーンショット", to: "AI社員に覚えさせる操作の元" },
  { from: "メール", to: "やりとりの型（記憶の元）" },
];

const FINDINGS: readonly ImportFinding[] = [
  {
    id: "customers",
    file: "顧客リスト_2026.xlsx（212 行）",
    found: "会社名・担当・電話・最後に連絡した日",
    proposal: "台帳「案件」に 204 件の下書き（同じ会社の 8 行はまとめる）",
    status: "waiting",
    action: "見て入れる",
  },
  {
    id: "invoice",
    file: "請求書_11月分.pdf",
    found: "税込・内訳あり・支払いの期日は 30 日",
    proposal: "ひな形「請求書（税込・内訳）」の案",
    status: "waiting",
    action: "ひな形にする",
  },
  {
    id: "screenshot",
    file: "案件サイト_絞り込み.png",
    found: "画面の操作 6 手順",
    proposal: "AI社員「営業」に覚えさせる操作の案",
    status: "waiting",
    action: "覚えさせる",
  },
];

const BASE: ImportViewProps = {
  aiName: "高本AI",
  kinds: KINDS,
  findings: FINDINGS,
  aiNote:
    "顧客リストの 212 行のうち 8 行は、ほかの行と同じ会社でした。まとめて 204 件の下書きにする案です。電話番号の全角・半角はそろえます。",
  done: [
    {
      id: "approach",
      when: "12/18",
      what: "過去のアプローチ文 12 通",
      count: 12,
      into: "記憶「アプローチ文は 3 段落」の元",
    },
    { id: "mail", when: "12/18", what: "過去のメール 38 通", count: 38, into: "記憶「メールは短く」の元" },
  ],
};

export const IMPORT: ImportViewProps = BASE;

export const IMPORT_EMPTY: ImportViewProps = { aiName: BASE.aiName, kinds: KINDS, findings: [], done: [] };

export const IMPORT_STOPPED: ImportViewProps = {
  ...BASE,
  findings: [
    ...FINDINGS,
    {
      id: "queued",
      file: "提案書_受託開発.docx",
      found: "まだ読んでいません",
      proposal: "AI が動き出したら読んで案を出します",
      status: "queued",
    },
  ],
  stopped:
    "ファイルを入れること・読み終わった案を本番に入れることは、いつもどおりできます。新しく入れたものを読むのは、AI が動き出してからです。",
};

export const IMPORT_DENIED: ImportViewProps = { ...IMPORT_EMPTY, denied: true };
