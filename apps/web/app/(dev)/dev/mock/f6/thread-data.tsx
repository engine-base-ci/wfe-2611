// 段 7 の下絵（mocks.tsx）のやり取りの見本の値（人・投稿・並び）。mocks.tsx が上限の 800 行を超えたので、値だけをここに分けた（v1.0.4 K-1439・R-161）
import { Mention, type Person, type PostView, type ThreadItem } from "@/features/F6/thread/views";

export const TAKA: Person = { name: "高本 聖斗", initial: "高" };
const SUZU: Person = { name: "鈴木 一郎", initial: "鈴", tone: "indigo" };
export const SATO: Person = { name: "佐藤 花子", initial: "佐", tone: "teal" };

const P_TAKA: PostView = {
  id: "m1",
  who: TAKA,
  time: "14:02",
  body: (
    <>
      山田様から、支払期日は<b>月末締め翌月末</b>でよいと返事がありました。
    </>
  ),
  notified: "鈴木",
  stars: 1,
  decided: true,
  menu: "own",
};
const P_SUZU: PostView = {
  id: "m2",
  who: SUZU,
  time: "10:20",
  body: (
    <>
      10/19 の追加対応は無償にした件、反映が要るかもしれません。<Mention>@高本</Mention> さん確認お願いします
    </>
  ),
  notified: "高本・佐藤",
  menu: "none",
};
const P_SATO_NEW: PostView = {
  id: "m3",
  who: SATO,
  time: "10:41",
  body: "無償で合意済みなら外して OK です。今日中に出せると助かります",
  changes: ["状態：作業中 → 保留"],
  notified: "高本・鈴木",
  isNew: true,
  menu: "none",
};
const CREATED: ThreadItem = {
  kind: "line",
  who: TAKA,
  own: true,
  text: (
    <>
      <b>高本</b> がチケットを作った
    </>
  ),
  time: "17:44",
};
export const THREAD_FULL: ThreadItem[] = [
  { kind: "day", label: "10/28（火）" },
  { kind: "post", post: P_TAKA },
  { kind: "day", label: "10/30（木）" },
  CREATED,
  {
    kind: "line",
    who: TAKA,
    own: true,
    text: (
      <>
        <b>高本</b> が状態を <b>未着手 → 作業中</b> に変えた
      </>
    ),
    time: "17:50",
  },
  { kind: "day", label: "11/01（土）" },
  {
    kind: "run",
    title: (
      <>
        <b>高本のAI</b> が請求書を作り、確認を流した
      </>
    ),
    meta: "09:00 → 09:12 ・ 12 分",
    result: "通った",
  },
  { kind: "post", post: P_SUZU },
  { kind: "post", post: P_SATO_NEW },
];
export const THREAD_PS0: ThreadItem[] = [{ kind: "day", label: "10/30（木）" }, CREATED];
