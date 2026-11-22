// 分身の部屋の下絵の見本の値（段 6・room の束）。人は 高本 聖斗（画面の字は「高本のAI」）・佐藤 花子・鈴木 一郎、会社 ENGINE BASE
import type { DoneDay, DoneRow } from "@/features/F5/room/done";
import type { GrowthView, NextRow, NowView } from "@/features/F5/room/overview";
import type { ConvItem, Entry } from "@/features/F5/room/talk";

export const GROWTH: GrowthView = { assigned: 18, passRate: 72, lastWeek: 61, workTime: "6.2h" };
export const GROWTH_NEW: GrowthView = { assigned: 0, passRate: null, workTime: "0h" };

export const NOW: NowView = { ticket: "EG-127", title: "発注ナビの応募文を作っています", since: "3 分前から", percent: 60 };
export const NEXT: readonly NextRow[] = [
  { ticket: "EG-121", title: "見積の根拠を確かめる", state: "確認中" },
  { ticket: "KR-031", title: "入金の照合を記録する", state: "承認済み", warn: true },
];
export const NEXT_STOPPED: readonly NextRow[] = [
  { ticket: "EG-130", title: "経費の申請を出し直す", state: "止まった", warn: true },
];

const SENT: DoneRow = {
  id: "a1",
  time: "10:42",
  kind: "ran",
  title: "請求書の PDF を先方にメールで送った",
  ticket: "EG-124",
  detail: "承認（11/02 10:30・高本）の後に実行",
  result: "完了",
  tone: "success",
};
const MADE: DoneRow = {
  id: "a2",
  time: "10:20",
  kind: "made",
  title: "請求書を作り、承認待ちに出した",
  ticket: "EG-128",
  detail: "確認項目 3 件のうち 3 件に AI がチェックを付けた",
  result: "承認待ち",
  tone: "warning",
};
const NOTE: DoneRow = {
  id: "a3",
  time: "10:05",
  kind: "made",
  title: "打ち合わせのまとめを書いた",
  ticket: "EG-133",
  detail: "成果物の版 1",
  result: "そのまま通った",
  tone: "success",
};
const FIXED: DoneRow = {
  id: "a4",
  time: "16:20",
  kind: "made",
  title: "見積の下書きを作った",
  ticket: "EG-131",
  detail: "高本が金額を直した（版 3）",
  result: "直された",
  tone: "warning",
};
const STOPPED: DoneRow = {
  id: "a5",
  time: "14:02",
  kind: "stopped",
  title: "経費の申請が止まった",
  ticket: "EG-130",
  detail: "止まった理由：領収書の日付が読めませんでした",
  result: "止まった",
  tone: "danger",
};
const APPLY: DoneRow = {
  id: "a6",
  time: "11:15",
  kind: "made",
  title: "求人の応募文を 3 本書いた",
  ticket: "EG-127",
  detail: "確認項目 2 件のうち 2 件に AI がチェックを付けた",
  result: "そのまま通った",
  tone: "success",
};
const BACK: DoneRow = {
  id: "a7",
  time: "18:40",
  kind: "ran",
  title: "提案書の骨組みが差し戻された",
  ticket: "EG-098",
  detail: "佐藤：「結論が先に見えない」",
  result: "差し戻し",
  tone: "warning",
};

export const DONE_DAYS: readonly DoneDay[] = [
  { label: "今日 11/2（月）", rows: [SENT, MADE, NOTE] },
  { label: "11/1（日）", rows: [FIXED, STOPPED, APPLY] },
  { label: "10/31（土）", rows: [BACK] },
];
export const DONE_STOPPED: readonly DoneDay[] = [{ label: "11/1（日）", rows: [STOPPED] }];
export const DONE_SUMMARY = { total: 23, passed: 19, fixed: 3, stopped: 1 } as const;

export const CONVS: readonly ConvItem[] = [
  { id: "c1", title: "来月の営業の段取りを考えたい", sub: "今日 09:40〜" },
  { id: "c2", title: "保守更新 3 社の更新案", sub: "11/01" },
  { id: "c3", title: "応募文の書き出しを柔らかく", sub: "10/30" },
];

const ME_Q: Entry = {
  kind: "msg",
  msg: { id: "m1", who: "me", time: "09:40", body: "12 月は既存のお客さんの保守更新と、新規を 3 件取りたい。何から手を付ける？" },
};
const AI_A: Entry = {
  kind: "msg",
  msg: {
    id: "m2",
    who: "ai",
    time: "09:41",
    body: "今月の数字から見ると、保守更新は 3 社が 12 月に期限です。新規は発注ナビの応募の採用率が 18% なので、3 件取るには 17 件ほど応募が要ります。順番の案です。",
    list: [
      "保守更新 3 社の更新案を今週中に出す（セイコー様は進行中）",
      "発注ナビの応募を週 4 件に増やす",
      "紹介先リストを作って、既存のお客さんに紹介をお願いする",
    ],
    took: "見たもの：営業グループの概要 ・ EG-124 保守更新 ・ 発注ナビ 10 月の応募結果",
  },
};
const ME_Q2: Entry = {
  kind: "msg",
  msg: { id: "m3", who: "me", time: "09:44", body: "保守更新の更新案は、セイコー様から先に出したい" },
};
const DAY: Entry = { kind: "day", label: "今日 11/2（月）" };

export const TALK_LIST: readonly Entry[] = [DAY, ME_Q, AI_A];
export const TALK_WORKING: readonly Entry[] = [
  ...TALK_LIST,
  ME_Q2,
  { kind: "work", text: "考えています…（EG-124 の見積を確かめています）" },
];
export const TALK_STOPPED: readonly Entry[] = [
  ...TALK_LIST,
  ME_Q2,
  { kind: "sys", text: "高本が AI を止めました。ここまでの返事は残っています" },
];
export const TALK_PERMISSION: readonly Entry[] = [
  ...TALK_LIST,
  ME_Q2,
  { kind: "sys", text: "高本のAI が許可を求めましたが、自動で断りました（許可に答える画面はまだ使えません）" },
  {
    kind: "msg",
    msg: { id: "m4", who: "ai", time: "09:45", body: "先方の請求書システムは開けなかったので、手元の見積の情報だけで更新案を作ります。" },
  },
];

const PANEL_ASK: Entry = {
  kind: "msg",
  msg: {
    id: "p1",
    who: "me",
    time: "10:41",
    body: "鈴木さんの書き込みのとおり、10/19 の追加対応は無償だったので外して作り直して",
  },
};
export const PANEL_TALK: readonly Entry[] = [
  PANEL_ASK,
  {
    kind: "msg",
    msg: {
      id: "p2",
      who: "ai",
      time: "10:41",
      body: "10/19 分（30,000 円）を外すと、合計は 1,716,000 円から 1,683,000 円になります。成果物を作り直してよければ、続けて任せてください。",
      took: "見たもの：やり取り 11/01 10:20 ・ 決定の 2 件 ・ EG-097 の単価",
    },
  },
];
export const PANEL_PROGRESS: readonly Entry[] = [
  { kind: "msg", msg: { id: "p3", who: "me", time: "10:45", body: "いまどこまで進んだ？" } },
  {
    kind: "msg",
    msg: {
      id: "p4",
      who: "ai",
      time: "10:45",
      body: "請求書の PDF を作り終えたところです。これから金額を見積と突き合わせます。",
      took: "見たもの：EG-128 本文",
    },
  },
];
export const PANEL_WORKING: readonly Entry[] = [
  PANEL_ASK,
  { kind: "work", text: "考えています…（EG-097 の単価を確かめています）" },
];
