// 目標を改訂する の仮の値（K-2003）。顧客 ENGINE BASE・会社の「受注 10 件」を 12 件に直す
import type { GoalEditViewProps } from "./views";

export const EDIT: GoalEditViewProps = {
  goal: "会社 › 受注",
  sub: "第 3 版になる · 前の版は残る",
  aiName: "高本AI",
  goalsHref: "/goals",
  allocationHref: "/goals/g-orders/allocation",
  repairHref: "/ai-staff",
  draft: { amount: "12", unit: "件", reason: "今期の受注が想定より早く進んだ" },
  primary: "改訂する（逆算の案を出す）",
  reviseNote:
    "改訂は上から。下の数字は自動では変わらず、逆算の案を各層の長が合意して確定します。合意が揃うまで「未配分」として赤で残ります。",
  cascadeNote: "大きい目標を変えると、下は逆算して配り直します。各層の長が合意して確定します。",
  cascade: [
    { id: "company", layer: "会社", changes: ["受注 10 件 → 12 件"], who: "あなたが決める" },
    { id: "jd", layer: "グループ", changes: ["受託開発 受注 10 → 12"], who: "そのまま降りる" },
    { id: "eg", layer: "グループ", changes: ["営業 受注 10 → 12"], who: "グループのマネージャー（高本）が合意" },
    {
      id: "person",
      layer: "個人",
      changes: ["高本 7 → 8", "田中 3 → 4"],
      who: "本人が合意 · 田中 美咲は合意待ちになる",
    },
    { id: "ai", layer: "AI社員", changes: ["営業社員 リード／月 60 → 72"], who: "成約率 2.6% の仮説から逆算" },
    {
      id: "plan",
      layer: "施策",
      changes: ["発注ナビ アプローチ／月 30 → 40", "近況メール 1 月 → 12 月に前倒し"],
      who: "高本AIの案 · 仮説と施策の画面に載る",
    },
    {
      id: "task",
      layer: "タスク",
      changes: ["印が付く 3 件", "追加の案 2 件（田中：北山大学 提案書）"],
      who: "今日・タスクの画面に出る",
    },
  ],
  impactAllocs: [
    { id: "eg", layer: "グループ", who: "営業", now: "10 件", next: "12 件" },
    { id: "taka", layer: "個人", who: "高本 聖斗", now: "7 件", next: "8 件" },
    { id: "tanaka", layer: "個人", who: "田中 美咲", now: "3 件", next: "4 件" },
    { id: "ai", layer: "AI社員", who: "営業社員", now: "60 件／月", next: "72 件／月" },
  ],
  impactTasks: [
    { id: "t1", title: "セイコー様へ提案の一次返信", owner: "高本 聖斗", mark: "目標が変わった" },
    { id: "t2", title: "京蟻 契約書案を送る", owner: "高本 聖斗", mark: "目標が変わった" },
    { id: "t3", title: "北山大学 提案書の一次案", owner: "田中 美咲", mark: "目標が変わった" },
  ],
  impactNote: "改訂するとグループの合計が足りなくなります。配り直しとタスクの増減は、高本AIが案を出します。",
  end: {
    title: "7〜9 月 新規開拓 12 件",
    note: "会社 › 営業 · 期間 7/1〜9/30 · 実績 9 件",
    orphans: 3,
  },
  linked: [
    {
      id: "l1",
      kind: "タスク",
      title: "◇◇様 前回提案の再打診",
      owner: "高本 聖斗",
      moves: ["retarget", "self", "stop"],
    },
    { id: "l2", kind: "タスク", title: "□□社 デモの再提案", owner: "田中 美咲", moves: ["retarget", "self", "stop"] },
    { id: "l3", kind: "配分", title: "田中 4 件 ／ 高本 8 件", owner: "—", moves: [], dest: "終了と同時に閉じる" },
    { id: "l4", kind: "仮説", title: "展示会経由で新規が増える", owner: "—", moves: ["keep"] },
  ],
  history: [
    {
      id: "v2",
      version: "第 2 版",
      at: "11/1",
      what: "受注 8 → 10 件",
      by: "高本 聖斗",
      tasks: "3 件に印 → 高本AIが 2 件の追加を提案 → 採用",
    },
    { id: "v1", version: "第 1 版", at: "10/1", what: "初版", by: "高本AI（たたき台）→ 高本 聖斗", tasks: "—" },
  ],
};

/** 層が無い会社（逆算は自分と AI社員の 2 行） */
export const EDIT_SOLO: GoalEditViewProps = {
  ...EDIT,
  sub: "第 3 版になる · 前の版は残る · 層が無いので逆算は 自分 と AI社員 の 2 行",
  solo: true,
  draft: { amount: "12", unit: "件", reason: "セイコー様の受注で今期の見込みが上がった" },
  primary: "第 3 版として保存する",
  reviseNote: "保存すると前の版は残ります。逆算の案を採ると、あなたと AI社員の配分が変わります。",
  cascadeNote: "下に配り直す案です。",
  cascade: [
    { id: "me", layer: "あなた", changes: ["6 件 → 7 件"], who: "差 ＋1 件" },
    {
      id: "ai",
      layer: "AI社員",
      changes: ["営業社員 4 件（リード 40）→ 5 件（リード 50）"],
      who: "差 ＋10 リード",
    },
  ],
};
