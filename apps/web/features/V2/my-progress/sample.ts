// 自分の目標 /my-progress の仮の値（K-2001）。顧客は ENGINE BASE。
//   数のつじつま：営業の受注 4/10（40%）・高本の受注 3/7（43%）＝タスクの画面で 1 件終えると 4/7・5/10 になる
import type { HandedGoalData, MyProgressViewProps, SharedDealData } from "./views";

const GOAL_LINKS = (id: string): HandedGoalData["links"] => [
  { label: "直す", href: `/goals/${id}/edit` },
  { label: "配る", href: `/goals/${id}/allocation` },
  { label: "自分のAIに聞く", href: "/ai/talk" },
];

/** 高本 聖斗（営業のマネージャー）の見え方 */
export const MY_PROGRESS: MyProgressViewProps = {
  lead: "上から配られた目標です。ここはあなたの分なので、本人が直接直せます（すぐ反映・承認なし）。",
  handed: [
    {
      id: "h1",
      owner: "グループ 営業",
      goal: "受注",
      target: "10件",
      actual: "4件",
      pct: 40,
      shown: "グループの全員",
      facts: [
        { k: "残り", v: "6件" },
        { k: "積み上げ方", v: "そのまま足す" },
        { k: "見せる相手", v: "グループの全員" },
        { k: "未配分", v: "なし" },
        { k: "紐づくもの", v: "施策 1 · タスク 3 · AI社員 1" },
      ],
      links: GOAL_LINKS("eg-order"),
    },
    {
      id: "h2",
      owner: "個人 高本",
      mine: true,
      goal: "受注",
      target: "7件",
      actual: "3件",
      pct: 43,
      shown: "本人と上のグループ",
      facts: [
        { k: "残り", v: "4件" },
        { k: "積み上げ方", v: "そのまま足す" },
        { k: "見せる相手", v: "本人と上のグループ" },
        { k: "未配分", v: "なし" },
        { k: "紐づくもの", v: "施策 0 · タスク 3 · AI社員 1" },
      ],
      links: GOAL_LINKS("takamoto-order"),
    },
  ],
  own: [
    { id: "o1", title: "提案書の質を上げる（レビュー指摘 3件以下）", now: "5", unit: "件" },
    { id: "o2", title: "残業を月5時間減らす", now: "−3", unit: "時間" },
  ],
  aiStaff: [
    { id: "s1", name: "AI営業社員", goal: "新規リード／月", given: "60件", actual: "41件" },
    { id: "s2", name: "AI経理社員", goal: "請求の当日発行", given: "100%", actual: "100%" },
  ],
  aiStaffEmpty: "",
  tasks: [
    { id: "t1", title: "セイコー様へ提案の一次返信を取りに行く", due: "今日" },
    { id: "t2", title: "京蟻 契約書案を送る", due: "明日" },
    { id: "t3", title: "ScoliVio 会津データ受領の段取り確認", due: "9/11" },
  ],
};

/** 佐藤 花子（受託開発の担当者）の見え方：自分の分だけ。会社の数字は出ない */
export const MY_PROGRESS_MEMBER: MyProgressViewProps = {
  lead: "佐藤さん（担当者）の分だけが出ます。会社の数字は見えません。",
  handed: [
    {
      id: "h1",
      owner: "グループ 受託開発",
      goal: "納期遵守",
      target: "95%",
      actual: "97%",
      pct: 102,
      shown: "グループの全員",
      facts: [
        { k: "残り", v: "0%" },
        { k: "積み上げ方", v: "そのまま足す" },
        { k: "見せる相手", v: "グループの全員" },
        { k: "紐づくもの", v: "施策 2 · タスク 11 · AI社員 1" },
      ],
      links: [{ label: "自分のAIに聞く", href: "/ai/talk" }],
    },
    {
      id: "h2",
      owner: "個人 佐藤",
      mine: true,
      goal: "納期遵守",
      target: "100%",
      actual: "100%",
      pct: 100,
      shown: "本人と上のグループ",
      facts: [
        { k: "残り", v: "0%" },
        { k: "積み上げ方", v: "そのまま足す" },
        { k: "見せる相手", v: "本人と上のグループ" },
        { k: "紐づくもの", v: "施策 1 · タスク 3 · AI社員 0" },
      ],
      links: [{ label: "自分のAIに聞く", href: "/ai/talk" }],
    },
  ],
  own: [{ id: "o1", title: "レビュー指摘を減らす", now: "2", unit: "件" }],
  aiStaff: [],
  aiStaffEmpty: "マネージャーに頼むか、託された AI社員を使えます。",
  tasks: [
    { id: "t1", title: "京蟻 ガチャ演出の実装", due: "今日" },
    { id: "t2", title: "セイコー 提案書の図を直す", due: "9/17" },
  ],
};

export const MY_PROGRESS_STOPPED: MyProgressViewProps = {
  ...MY_PROGRESS,
  stopped: {
    text: "人が見る・押す物はそのままです。AI社員の実績の積み上げだけが止まっています。",
    link: { label: "止まっているものを直す", href: "/automations/hnavi-check/repair" },
  },
};

export const SHARED_DEALS: readonly SharedDealData[] = [
  { id: "d1", deal: "セイコー 食品パッケージ画像編集SaaS", stage: "提案", next: "一次返信の確認 · 今週" },
  { id: "d2", deal: "京蟻 オンラインガチャ", stage: "受注", next: "契約書の締結 · 9/11" },
];
export const SHARED_NOTE = "閲覧のみです。目標・タスク・金額は見えません。";

export const MY_PROGRESS_EMPTY_BODY =
  "目標が配られるか、自主目標を足すと、ここに並びます。配られた分の進み・自主目標・自分の AI社員への配分を、本人がここで管理します。";
