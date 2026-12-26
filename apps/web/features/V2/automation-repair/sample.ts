// 覚え直させる の仮の値（K-2007）。顧客は ENGINE BASE・人は 高本 聖斗
import type { AutomationRepairViewProps, RepairDone, RepairStopped } from "./views";

const NAME = "発注ナビ 新着案件の取り込み";

export const STOPPED: RepairStopped = {
  name: NAME,
  at: "手順 3/6",
  when: "9/10 06:03",
  reason: "「条件で絞る」のボタンが見つからない",
  guess: "発注ナビの画面が変わったようです",
  steps: [
    { no: 1, text: "発注ナビにログインする（預けてあるログイン情報を使う）", status: "ok" },
    { no: 2, text: "新着案件の一覧を開く", status: "ok" },
    { no: 3, text: "条件（Web/アプリ・100万円以上）で絞る", status: "missing" },
    { no: 4, text: "1 件ずつ詳細を開いて要件を読む", status: "pending" },
    { no: 5, text: "条件に合うものを台帳「案件」に入れる", status: "pending" },
    { no: 6, text: "合わないものは理由を付けて見送る", status: "pending" },
  ],
  aiName: "高本AI",
  aiText:
    "発注ナビの絞り込みが「検索条件」のパネルに移っています。AI に画面を見せて手順 3 だけ作り直させます。あなたのブラウザで動くので、ログインし直しは要りません。2〜3 分です。",
  choices: [
    {
      value: "ai",
      title: "AI に覚え直させる",
      note: "画面を見て手順 3 を作り直す。できたら外に出さずに 1 回動かして見せる",
    },
    { value: "self", title: "自分でやって見せる", note: "あなたが 1 回操作し、それを覚える" },
    { value: "drop", title: "この手順はやめる", note: "担当業務から外す。台帳への取り込みは手作業になる" },
  ],
  selected: "ai",
};

export const DONE: RepairDone = {
  name: NAME,
  summary:
    "手順 3 を「検索条件のパネルを開く → 種別と金額を入れる → 適用」に置き換え、外に出さずに 1 回通しました（12 件を読めました）。",
  versions: [
    { ver: "第 3 版", date: "9/10", changed: "手順 3（絞り込みの変更に合わせた）", by: "AI（高本 聖斗が承認）" },
    { ver: "第 2 版", date: "8/20", changed: "手順 5（台帳の項目が増えたのに合わせた）", by: "AI" },
    { ver: "第 1 版", date: "8/04", changed: "はじめの設定のときに覚えた", by: "高本 聖斗の操作から" },
  ],
};

const DUTIES_HREF = "/duties";

export const REPAIR_STOPPED: AutomationRepairViewProps = { stopped: STOPPED, dutiesHref: DUTIES_HREF };
export const REPAIR_DONE: AutomationRepairViewProps = { done: DONE, dutiesHref: DUTIES_HREF };
export const REPAIR_NONE: AutomationRepairViewProps = { dutiesHref: DUTIES_HREF };
