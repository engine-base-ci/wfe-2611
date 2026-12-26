// 台帳の 1 件 /records/:id の仮の値（K-2004）。台帳の画面（records/sample.ts）の「みなと食品 画像編集サービス」と同じ 1 件。
//   つじつま：金額 3,300,000 円・着手金はその 30% の 990,000 円・提案日 9/3 から 7 日動いていない（今日は 9/10）。
import type { RecordDetailViewProps, RecordMove } from "./views";

export const TODAY = "2026-09-10";

/** 左の一覧：台帳「案件」の 6 件（台帳の画面 records/sample.ts と同じ並び） */
const SIBLINGS: RecordDetailViewProps["siblings"] = [
  { id: "deal-minato", title: "みなと食品 画像編集サービス", stage: "提案" },
  { id: "deal-aoba", title: "あおば商店 オンライン抽選", stage: "受注" },
  { id: "deal-kitayama", title: "北山大学 画像解析", stage: "制作中" },
  { id: "deal-hikari", title: "ひかり亭 テーブル注文", stage: "引合" },
  { id: "deal-sakura", title: "さくら工務店 コーポレートサイト", stage: "制作中" },
  { id: "deal-towa", title: "東和商事 業務システム", stage: "提案" },
];

export const DETAIL: RecordDetailViewProps = {
  id: "deal-minato",
  title: "みなと食品 画像編集サービス",
  ask: "提案のまま 7 日動いていません。追いメールを承認して返事を取りに行くか、受注が決まっていれば「次の段階へ」を押します。",
  log: [
    { at: "9/1", who: "高本 聖斗", what: "引合を登録" },
    { at: "9/3", who: "高本 聖斗", what: "提案書を出して「提案」へ" },
    { at: "9/10 06:40", who: "営業のAI社員", what: "追いメールを下書き" },
    { at: "9/10 06:41", who: "高本AI", what: "下書きを確認" },
    { at: "9/10", who: "高本 聖斗", what: "追いメールの承認待ち", mark: "now" },
    { at: "この後", who: "みなと食品", what: "一次返信", mark: "wait" },
  ],
  siblings: SIBLINGS,
  ledgerName: "案件",
  stages: ["引合", "提案", "受注", "制作中", "納品", "請求", "入金"],
  stage: "提案",
  stageNote: "7 日動いていません",
  stuck: true,
  fields: [
    { label: "顧客", value: "株式会社みなと食品・山田 様" },
    { label: "金額", value: "3,300,000 円（税込）" },
    { label: "着手金", value: "990,000 円（30%・契約時）" },
    { label: "確度", value: "70%" },
    { label: "出どころ", value: "紹介（既存のお客様）" },
    { label: "担当", value: "高本 聖斗" },
    { label: "提案日", value: "2026-09-03" },
  ],
  links: [
    { kind: "task", title: "一次返信を取りに行く", note: "タスク・今日", href: "/tasks" },
    { kind: "approval", title: "追いメール（下書き）", note: "承認待ち・高本AI が確認済み", href: "/approvals" },
    { kind: "file", title: "提案書_みなと食品_v2.pdf", note: "添付・9/3" },
    { kind: "audit", title: "記録 11 件", note: "最後：9/10 06:40 営業のAI社員が追いメールを下書き", href: "/audit" },
  ],
  nextStage: "受注",
  canEdit: true,
  ai: "高本AI",
  today: TODAY,
};

export const MOVE: RecordMove = {
  to: "受注",
  dateLabel: "受注日",
  date: TODAY,
  amountLabel: "契約金額（税込）",
  amount: "3,300,000",
  ai: "高本AI",
  dispatch: [
    { id: "invoice", title: "経理のAI社員 → 着手金 990,000 円の請求書", note: "確認の後、承認待ちへ" },
    { id: "kickoff", title: "営業のAI社員 → キックオフの日程の候補メール", note: "確認の後、承認待ちへ" },
    { id: "goal", title: "目標「今期の成約」に 1 件を足す", note: "実績として積みます。承認は要りません" },
  ],
};

/** 閲覧のみの人：段階と次の予定だけ（金額・担当・添付は出ない） */
export const GUEST: RecordDetailViewProps = {
  id: DETAIL.id,
  siblings: [
    { id: "deal-minato", title: "みなと食品 画像編集サービス", stage: "提案" },
    { id: "deal-aoba", title: "あおば商店 オンライン抽選", stage: "制作中" },
  ],
  title: DETAIL.title,
  ledgerName: DETAIL.ledgerName,
  stages: DETAIL.stages,
  stage: "提案",
  fields: [
    { label: "段階", value: "提案（9/3 から）" },
    { label: "次の予定", value: "一次返信の確認・今週" },
  ],
  links: [],
  canEdit: false,
  readOnly: { note: "閲覧のみです。金額・担当・添付は表示されません。" },
  today: TODAY,
};

export const REPAIR_HREF = "/automations/auto-01/repair";
