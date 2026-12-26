// 目標の配分の仮の値（K-2003）。顧客 ENGINE BASE・営業のグループの「受注 10 件」を配る
import type { GoalAllocationViewProps } from "./views";

export const ALLOCATION: GoalAllocationViewProps = {
  goal: "営業 › 受注 10 件",
  sub: "配れる人：グループのマネージャー · 合意を取る",
  primary: "配る",
  goalsHref: "/goals",
  membersHref: "/members",
  repairHref: "/ai-staff",
  layerDraft: { parent: "グループ 営業", showTo: "層の全員" },
  totals: [
    { label: "配った", value: "10 / 10 件", note: "営業の受注 10 件のうち" },
    { label: "合意待ち", value: "3 件", note: "田中 美咲が受けるまで赤で残る", tone: "danger" },
    { label: "積み上がり", value: "4 件", note: "高本 3 件 · 田中 1 件" },
  ],
  rows: [
    {
      id: "taka",
      layer: "個人（あなた）",
      who: "高本 聖斗",
      amount: "7",
      unit: "件",
      done: 3,
      target: 7,
      doneText: "3 / 7 件",
      status: { label: "成立", tone: "success" },
    },
    {
      id: "tanaka",
      layer: "個人",
      who: "田中 美咲",
      amount: "3",
      unit: "件",
      done: 1,
      target: 3,
      doneText: "1 / 3 件",
      status: { label: "合意待ち", tone: "warning" },
    },
    {
      id: "ai-sales",
      layer: "AI社員（高本の下）",
      who: "営業社員",
      amount: "60",
      unit: "件／月 リード",
      done: 41,
      target: 60,
      doneText: "41 / 60 件",
      status: { label: "成立", tone: "success" },
    },
  ],
  unassigned: [],
  visibility: [
    { id: "company", layer: "会社", showTo: "経営層だけ", down: "全部", side: "—" },
    { id: "jd", layer: "グループ 受託開発", showTo: "グループのマネージャーまで", down: "下のグループまで", side: "—" },
    { id: "eg", layer: "グループ 営業", showTo: "グループの全員", down: "個人まで", side: "見せる（引き継ぎのため）" },
    { id: "kr", layer: "グループ 経理", showTo: "グループの全員", down: "個人まで", side: "見せない" },
    { id: "person", layer: "個人", showTo: "本人とグループのマネージャー", down: "自分の AI社員", side: "—" },
  ],
  conversions: [
    {
      id: "c1",
      from: "会社 売上 12,000,000 円",
      to: "営業 受注 10 件",
      how: "変換して足す：平均単価 1,200,000 円 × 件数",
    },
    {
      id: "c2",
      from: "営業 受注 10 件",
      to: "営業社員 リード 60 件／月",
      how: "足さない：成約率 2.6% の仮説でつなぐ。効かなければ仮説を見直す",
    },
    {
      id: "c3",
      from: "会社 売上",
      to: "受託開発 納期遵守 95%",
      how: "足さない：納期遵守 → リピート率 の仮説でつなぐ",
    },
  ],
  modes: [
    { id: "m1", path: "会社 → グループ", base: "そのまま指示", thisGoal: "そのまま指示", agree: false },
    {
      id: "m2",
      path: "グループ → 個人",
      base: "合意を取る",
      thisGoal: "合意を取る（田中 美咲は合意待ち）",
      agree: true,
    },
    { id: "m3", path: "個人 → 自分の AI社員", base: "そのまま指示", thisGoal: "そのまま指示", agree: false },
  ],
};

/** 配り切れていない（未配分が赤で残る） */
export const ALLOCATION_REMAIN: GoalAllocationViewProps = {
  ...ALLOCATION,
  tab: "unassigned",
  totals: [
    { label: "配った", value: "8 / 10 件", note: "営業の受注 10 件のうち" },
    { label: "未配分", value: "2 件", note: "配り切るまで赤で残る", tone: "danger" },
    { label: "積み上がり", value: "4 件", note: "高本 3 件 · 田中 1 件" },
  ],
  unassigned: [
    {
      id: "u1",
      title: "営業 › 受注 10 件",
      note: "高本 7 件 ＋ 田中 1 件 ＝ 8 件。あと 2 件が誰にも配られていません",
      amount: "2 件",
    },
    { id: "u2", title: "田中 美咲 › 受注 1 件", note: "合意待ち。受けるまで未配分と同じ扱いです", amount: "1 件" },
  ],
};

/** 層が無い会社（配る先は自分と AI社員だけ） */
export const ALLOCATION_SOLO: GoalAllocationViewProps = {
  ...ALLOCATION,
  goal: "会社 › 受注 10 件",
  sub: "層が無い会社。配る先は あなた と 自分の AI社員 だけ",
  primary: "この配分で確定する",
  solo: true,
  totals: [
    { label: "配った", value: "10 / 10 件", note: "あなた 6 件 · 営業社員 4 件" },
    { label: "未配分", value: "0 件", note: "配り切られています", tone: "success" },
    { label: "積み上がり", value: "4 件", note: "あなた 3 件 · 営業社員 1 件" },
  ],
  rows: [
    {
      id: "taka",
      layer: "あなた",
      who: "高本 聖斗",
      amount: "6",
      unit: "件",
      done: 3,
      target: 6,
      doneText: "3 / 6 件",
      status: { label: "確定", tone: "success" },
    },
    {
      id: "ai-sales",
      layer: "AI社員 · 4 件を 新規リード 40 件 に変換",
      who: "営業社員",
      amount: "4",
      unit: "件",
      done: 1,
      target: 4,
      doneText: "1 / 4 件（リード 12 / 40 件）",
      status: { label: "確定", tone: "success" },
    },
  ],
  conversions: [
    {
      id: "c1",
      from: "会社 受注 4 件",
      to: "営業社員 新規リード 40 件",
      how: "変換して足す：過去の受注率 10% から逆算",
    },
  ],
  ai: {
    name: "高本AI",
    text: "4 件を営業社員に配るなら、過去の受注率 10% から 新規リード 40 件 に変換して持たせます。あなたの 6 件は、既存の関係先からの見込みです。",
  },
};
