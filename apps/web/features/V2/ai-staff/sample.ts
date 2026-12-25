// AI社員（/ai-staff）の仮の値（K-2006）。ワークスペースは ENGINE BASE・見ている人は 高本 聖斗
import type { AiStaffCreate, AiStaffViewProps } from "./views";

export const AI_STAFF: AiStaffViewProps = {
  cloneName: "高本AI",
  cloneNote:
    "AI社員はあなたと直接はやりとりしません。私が窓口になって指示を配り、上がってきたものを一次確認します。今 3 体、プランの上限は 5 体です。",
  used: 3,
  limit: 5,
  staff: [
    {
      id: "sales",
      name: "営業社員",
      source: "運営が配布",
      duties: ["案件サイトの新着の取り込み", "アプローチ文の下書き"],
      scope: "営業 EG",
      entrustedTo: "高本 聖斗（自分）",
      state: { label: "止まっている（覚え直し待ち）", tone: "warning" },
    },
    {
      id: "accounting",
      name: "経理社員",
      source: "運営が配布",
      duties: ["請求書の作成", "入金の照合"],
      scope: "経理 KR",
      entrustedTo: "高本 聖斗（自分）",
      state: { label: "稼働中", tone: "success" },
    },
    {
      id: "support",
      name: "CS社員",
      source: "ワークスペースで作成",
      duties: ["問い合わせの一次返信", "近況メール"],
      scope: "ワークスペース全体",
      entrustedTo: "ワークスペースの全員",
      state: { label: "稼働中", tone: "success" },
    },
  ],
  entrusted: [],
};

export const AI_STAFF_CREATE: AiStaffCreate = {
  source: "catalog",
  sources: [
    { value: "catalog", label: "運営が配っているものから選ぶ", note: "定義は編集できません。個人ルールだけ足せます" },
    { value: "workspace", label: "ワークスペースで作る", note: "担当業務を高本AIと一緒に決めます" },
    { value: "personal", label: "個人で作る", note: "自分だけが使います。ほかの人には見えません" },
  ],
  share: "me",
  shareOptions: [
    { value: "me", label: "自分だけ" },
    { value: "all", label: "ワークスペースの全員" },
    { value: "eg", label: "営業 EG（グループ）" },
    { value: "sato", label: "佐藤 花子" },
  ],
  catalog: [
    { key: "estimate", name: "見積社員", does: "案件の要件から見積の下書きを作る" },
    { key: "minutes", name: "議事録社員", does: "打ち合わせの録音から議事録と次のタスクを作る" },
    { key: "hiring", name: "採用社員", does: "応募者の一次の絞り込み", locked: "プロプランのみ" },
  ],
  catalogNote: "使えるかどうかは プラン・ワークスペース・権限 の 3 つで決まります。使えないものは訳が出ます。",
};
