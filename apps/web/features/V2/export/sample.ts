// 持ち出す /export の仮の値（K-2005）。顧客は ENGINE BASE・見ている人は 高本 聖斗
import type { ExportViewProps } from "./views";

const BASE: ExportViewProps = {
  targets: [
    { key: "model", label: "会社モデル", detail: "目標・台帳の形・担当業務・グループ・ルール・記憶", checked: true },
    { key: "records", label: "台帳のデータ", detail: "案件 6 件・請求 5 件・問い合わせ 10 件", checked: true },
    { key: "files", label: "添付ファイル", detail: "14 個・22 MB", checked: true },
    { key: "log", label: "記録", detail: "誰が・いつ・何をしたか 31 件", checked: true },
    { key: "talk", label: "高本AIとの会話", checked: true },
  ],
  formats: [
    { value: "json", label: "JSON（会社モデルは、そのまま別の Kaname に読み込める）" },
    { value: "csv", label: "CSV（台帳のデータだけ）" },
    { value: "zip", label: "まとめて ZIP" },
  ],
  format: "json",
  history: [
    { id: "1201", when: "12/1", what: "台帳のデータ", format: "CSV", who: "高本 聖斗" },
    { id: "1101", when: "11/1", what: "全部", format: "まとめて ZIP", who: "高本 聖斗" },
  ],
};

export const EXPORT: ExportViewProps = BASE;

export const EXPORT_FIRST: ExportViewProps = { ...BASE, history: [] };

export const EXPORT_STOPPED: ExportViewProps = {
  ...BASE,
  stopped: "持ち出しは、AI が止まっていてもいつもどおりできます。",
};

export const EXPORT_DENIED: ExportViewProps = { ...BASE, denied: true };
