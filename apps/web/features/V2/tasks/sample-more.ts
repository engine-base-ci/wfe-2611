// タスク /tasks の仮の値の続き（K-2001）：小窓（足す・引き継いでもらう）・詰まっている・引き継げる仕事・行き先のないタスク・担当者の見え方・空
import type { BlockedRowData, MemberTaskData, TasksBlockedViewProps } from "./others";
import type { TasksMemberViewProps, TasksQueueViewProps } from "./others";
import type { ActData } from "./rows";
import { AI_NAME, NAV, REPAIR_HREF } from "./sample";
import type { TaskAddData, TaskHandoverData } from "./views";

export const ADD: TaskAddData = {
  title: "SOICO 概算見積を出す",
  nextMove: "先方の工数表を読み、金額の幅を出す",
  goal: "order",
  goals: [
    { value: "order", label: "あなたの受注 7件（営業 › 高本）", hint: "高本AIの候補" },
    { value: "sales", label: "今期の売上 12,000,000円（会社）" },
    { value: "own", label: "自主目標にする", hint: "上と関係なく自分で決める" },
    { value: "none", label: "まだ決めない", hint: "行き先のないタスクとして赤で残ります" },
  ],
  owner: "takamoto",
  owners: [
    { value: "takamoto", label: "高本 聖斗" },
    { value: "tanaka", label: "田中 美咲" },
    { value: "ai-sales", label: "AI営業社員" },
  ],
  estimate: "1h30",
  due: "2026-09-11",
  ai: "SOICO は発注ナビ経由の案件なので「あなたの受注 7件」に紐づけるのが自然です。見積の段階なので受注の実績には積まず、案件の段階が「提案」に動きます。",
};

export const HANDOVER: TaskHandoverData = {
  target: "京蟻 契約書案を送る · あなたの受注 7件 · 期限 明日 · 見込み 45分 · 今の担当：高本",
  to: "tanaka",
  people: [
    { value: "tanaka", label: "田中 美咲（営業）", load: "4 件 · 9h", free: "明日の午後", how: "合意を取る" },
    { value: "sato", label: "佐藤 花子（受託開発）", load: "6 件 · 14h", free: "来週", how: "合意を取る" },
    { value: "ai-keiri", label: "AI経理社員", load: "なし", free: "今すぐ", how: "そのまま渡る" },
  ],
  word: "押印欄を足して送るところまでお願いします。",
  note: "引き継いでもらうと、田中さんに合意待ちが届きます。受けたらタスクは田中さんの今日のタスクに並び、終えた時の実績はあなたの受注 7件に積まれます。",
};

const BLOCKED_ROWS: readonly BlockedRowData[] = [
  {
    id: "k1",
    title: "◯◯商事 見積の再提出",
    owner: "佐藤",
    reason: { label: "保留：返事待ち", tone: "warning" },
    detail: "先方の担当者が異動。新しい担当が決まったら再開",
    since: "12日",
    acts: [
      { label: "催促のメールを下書きさせる", variant: "outlined" },
      { label: "来期に回す", variant: "ghost" },
    ],
  },
  {
    id: "k2",
    title: "セイコー 着手金の請求書",
    owner: "AI経理社員",
    reason: { label: "承認待ち", tone: "warning" },
    detail: "あなたの承認で止まっている",
    since: "14時間",
    acts: [{ label: "承認待ちを開く", variant: "primary", href: "/approvals" }],
  },
  {
    id: "k3",
    title: "発注ナビ 新着の確認",
    owner: "AI営業社員",
    reason: { label: "AI社員が止まった", tone: "danger" },
    detail: "画面が変わり、覚えた操作が途中で止まった",
    since: "2時間",
    acts: [{ label: "覚え直させる", variant: "outlined", href: REPAIR_HREF }],
  },
  {
    id: "k4",
    title: "経費の領収書を読み込む",
    owner: "AI事務社員",
    reason: { label: "PC が閉じている", tone: "neutral" },
    detail: "あなたの PC が起きたら続きから",
    since: "昨夜",
    acts: [{ label: "起きたら続き（そのまま）", variant: "ghost" }],
  },
];

export const TASKS_BLOCKED: TasksBlockedViewProps = {
  aiName: AI_NAME,
  nav: { ...NAV, current: "blocked" },
  rows: BLOCKED_ROWS,
  ai: {
    text: "4 件のうち、あなたが動けば解けるのは承認待ちの 1 件だけです。◯◯商事は催促の下書きを作っておきます。",
    acts: [],
  },
};

const TAKE: readonly ActData[] = [{ label: "引き継ぐ", variant: "outlined" }];

export const TASKS_POOL: TasksQueueViewProps = {
  aiName: AI_NAME,
  nav: { ...NAV, current: "pool" },
  title: "引き継げる仕事",
  sub: "同じグループ（営業）で残っている仕事です。あなたの今日の分は終わっています",
  rows: [
    {
      id: "p1",
      title: "△△社 提案書の一次案を作る",
      level: "single",
      note: "次の一手：要件の 3 点を先方に確認してから · 田中の受注 3件（終わると残り 2・実績は田中さんの目標に積む）",
      owner: "田中",
      due: "明日",
      time: "2h00",
      acts: TAKE,
    },
    {
      id: "p2",
      title: "◎◎社 見積の再提出",
      level: "single",
      note: "次の一手が空です。高本AIが下書きします · 田中の受注 3件",
      owner: "田中",
      due: "9/11",
      time: "40分",
      acts: TAKE,
    },
    {
      id: "p3",
      title: "発注ナビ 新着の確認（今日分）",
      level: "single",
      note: "新規リード 60件／月",
      owner: "AI営業社員",
      tag: { label: "実行中", tone: "progress" },
      due: "今日",
    },
  ],
  note: "引き継ぐと、田中さん（かマネージャー）に合意を取ります。成立したらあなたのタスクになり、実績は田中さんの目標に積みます（誰の目標かは変わりません）。",
  ai: {
    text: "あなたの今日の分は終わりました。田中さんの △△社 提案書は明日期限で、田中さんは今日 SOICO の商談で手が塞がっています。あなたが引き継ぐなら、私が一次案を作っておきます。",
    acts: [
      { label: "引き継いで一次案を作らせる", variant: "primary" },
      { label: "今日はここまで", variant: "ghost" },
    ],
  },
};

const PICK: readonly ActData[] = [{ label: "目標を選ぶ", variant: "outlined" }];

export const TASKS_ORPHAN: TasksQueueViewProps = {
  aiName: AI_NAME,
  nav: { ...NAV, current: "orphan" },
  title: "行き先のないタスク",
  sub: "どの目標にも紐づいていないタスクです。目標を選ぶまで赤で残ります",
  rows: [
    {
      id: "o1",
      title: "◇◇様 前回提案の再打診",
      level: "single",
      note: "目標「Q2 新規開拓」が終了した · 担当 高本",
      tag: { label: "行き先がない", tone: "danger" },
      due: "9/4",
      time: "20分",
      tone: "danger",
      acts: PICK,
    },
    {
      id: "o2",
      title: "名刺のデータ化（8月分）",
      level: "single",
      note: "足した時に目標を決めなかった",
      owner: "AI事務社員",
      tag: { label: "行き先がない", tone: "danger" },
      due: "8/31",
      tone: "danger",
      acts: PICK,
    },
    {
      id: "o3",
      title: "SOICO 提案書のたたき台",
      level: "single",
      note: "足した時に目標を決めなかった",
      owner: "AI営業社員",
      tag: { label: "行き先がない", tone: "danger" },
      due: "9/11",
      tone: "danger",
      acts: PICK,
    },
  ],
  note: "3 件。目標の「未配分」と同じで、赤で出して、目標を選ぶまで残します。「目標を選ぶ」は行の中で終わります。",
  ai: {
    text: "3 件の振り分け案です。◇◇様は あなたの受注 7件 へ、SOICO も同じく受注へ、名刺は自主目標に。まとめて反映しますか？",
    acts: [
      { label: "まとめて反映", variant: "primary" },
      { label: "1 件ずつ", variant: "ghost" },
    ],
  },
};

const MEMBER_ROWS: readonly MemberTaskData[] = [
  { id: "m1", title: "京蟻 ガチャ演出の実装", nextMove: "演出 3 パターンのうち 2 つ目", due: "今日", estimate: "3h" },
  {
    id: "m2",
    title: "セイコー 提案書の図を直す",
    nextMove: "佐藤AIが下書き → あなたが直す",
    due: "9/17",
    estimate: "1h",
  },
  { id: "m3", title: "京蟻 β の不具合 2 件", nextMove: "完了", due: "済み", estimate: "2h", done: true },
];

export const TASKS_MEMBER: TasksMemberViewProps = {
  aiName: "佐藤AI",
  who: "佐藤 花子 · 受託開発 · 会社の数字は出ません",
  rows: MEMBER_ROWS,
  note: "配られたタスクの「目標への寄与」は、あなたに見える目標（納期遵守 95%）だけに出ます。",
  ai: {
    text: "演出の 2 つ目は前回の型（フェード → 拡大）で下書きできます。作っておきますか？",
    acts: [
      { label: "作っておいて", variant: "outlined" },
      { label: "自分でやる", variant: "ghost" },
    ],
  },
};

export const TASKS_EMPTY_BODY =
  "最初の 1 件を足すと、ここに並びます。人の分も AI社員の分も同じ一覧に出て、どのタスクも目標か自主目標に紐づきます。";

export const TASKS_SETUP_BODY =
  "PC をつないで、自分のAIと話して、たたき台を作るところからです。10 分ほどで終わります。";
