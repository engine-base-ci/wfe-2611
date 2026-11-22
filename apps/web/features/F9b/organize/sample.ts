// 段 10b の下絵の見本の値（会社 ENGINE BASE・人は 高本 聖斗・取引先 セイコー株式会社・番号は K-101〜K-140）。字は全部仮。
import type { ListItem } from "@/features/F4/ticket-list/use-ticket-list";
import type { DraftPoint, FoundTicket } from "./views";
import type { RepeatView, SearchHit } from "./views-2";

export const ME = "高本 聖斗";
export const FROM_NO = "K-123";
export const FROM_TITLE = "10 月分の請求書をセイコー株式会社へ送る";
export const DRAFT_TITLE = "11 月分の請求書をセイコー株式会社へ送る";

export const FOUND: readonly FoundTicket[] = [
  {
    number: "K-123",
    title: FROM_TITLE,
    state: "完了",
    tone: "success",
    doneOn: "10/31",
    group: "経理",
    excerpt: "セイコー株式会社 の 10 月分の請求書を PDF で作り、先方の担当（山田様）にメールで送る。",
  },
  {
    number: "K-118",
    title: "9 月分の請求書をセイコー株式会社へ送る",
    state: "完了",
    tone: "success",
    doneOn: "9/30",
    group: "経理",
    excerpt: "9 月に納めた作業の請求書。宛名は山田様宛てで、振込先は前月と同じ。",
  },
  {
    number: "K-107",
    title: "京蟻システム株式会社 の月次の請求書を作る",
    state: "完了",
    tone: "success",
    doneOn: "8/29",
    group: "受託開発",
    excerpt: "京蟻システム株式会社 へ毎月の請求書を送る手順。月末の前日に金額を確かめる。",
  },
];

export const FOUND_GONE: readonly FoundTicket[] = [{ ...FOUND[0]!, gone: true }, FOUND[1]!, FOUND[2]!];

export const DRAFT_POINTS: readonly DraftPoint[] = [
  { label: "題名", text: DRAFT_TITLE, changed: true },
  { label: "目的", text: "セイコー株式会社 に、11 月分の請求書を期日までに PDF で送る。", changed: true },
  { label: "完了の条件", text: "請求書の PDF を作り、先方の担当（山田様）にメールで送ったこと。" },
  { label: "期限", text: "11 月 30 日", changed: true },
];

export const REPEAT_ONE: RepeatView = {
  id: "invoice",
  ask: "請求書は必要ないですか？",
  why: "毎月月末に セイコー株式会社 へ請求書を作っています（前回：10 月 31 日・K-123）",
};
export const REPEAT_TWO: RepeatView = {
  id: "minutes",
  ask: "週の初めの定例の議事録は要りませんか？",
  why: "毎週月曜に 営業の定例の議事録を作っています（前回：11 月 17 日・K-131）",
};

const base = { kind: { id: "k1", name: "タスク" }, delegated_to_clone: false, overdue: false } as const;
const stage = (key: string, name: string) => ({ id: key, name, key });
const who = (name: string) => ({ id: name, display_name: name });

/** 一覧の見本の行（5 行） */
export const LIST_ROWS: ListItem[] = [
  {
    ...base,
    id: "t131",
    number: "K-131",
    title: "営業の定例の議事録を作る",
    stage: stage("doing", "作業中"),
    assignee: who("佐藤 花子"),
    due_on: "2026-11-25",
    updated_at: "2026-11-21T09:10:00+09:00",
  },
  {
    ...base,
    id: "t134",
    number: "K-134",
    title: "京蟻システム株式会社 へ見積書を送る",
    stage: stage("awaiting_approval", "承認待ち"),
    assignee: who("鈴木 一郎"),
    due_on: "2026-11-26",
    updated_at: "2026-11-20T17:30:00+09:00",
  },
  {
    ...base,
    id: "t128",
    number: "K-128",
    title: "新しい取引先の登録の手順を直す",
    stage: stage("doing", "作業中"),
    assignee: who(ME),
    due_on: "2026-11-28",
    updated_at: "2026-11-20T11:05:00+09:00",
  },
  {
    ...base,
    id: "t123",
    number: "K-123",
    title: FROM_TITLE,
    stage: stage("done", "完了"),
    assignee: who(ME),
    due_on: "2026-10-31",
    updated_at: "2026-10-31T16:40:00+09:00",
  },
  {
    ...base,
    id: "t118",
    number: "K-118",
    title: "9 月分の請求書をセイコー株式会社へ送る",
    stage: stage("done", "完了"),
    assignee: who(ME),
    due_on: "2026-09-30",
    updated_at: "2026-09-30T15:20:00+09:00",
  },
];

export const HITS: readonly SearchHit[] = [
  {
    number: "K-123",
    title: FROM_TITLE,
    state: "完了",
    tone: "success",
    before: "請求書の PDF を作り、先方の担当（",
    match: "山田様",
    after: "）にメールで送ったこと。",
  },
  {
    number: "K-118",
    title: "9 月分の請求書をセイコー株式会社へ送る",
    state: "完了",
    tone: "success",
    before: "9 月に納めた作業の請求書。宛名は",
    match: "山田様",
    after: "宛てで、振込先は前月と同じ。",
  },
  {
    number: "K-107",
    title: "京蟻システム株式会社 の月次の請求書を作る",
    state: "完了",
    tone: "success",
    before: "金額に迷ったら、先に",
    match: "山田様",
    after: "へ電話で確かめる。",
  },
];
