"use client";
// 段 10b（チケットの整理）の下絵のモック（部品先行・枝 c/段10b）。本番と同じ部品（components/k・features/F4 の作る面と一覧・features/F9b/organize）に決めた値を並べる。
//   1 つの id ＝ 1 つの状態。ticket は段 10b の親・leaf はその状態を本物にする画面の葉（K-1015〜K-1019）。
//   製品の時点（ps）：PS0 PC がつながっていない（探せない）／PS2 使っている（チケットが在る）
//   描き手：render.tsx（会話・作る面）／render-2.tsx（一覧・消す確かめ・探す欄）
import type { ReactNode } from "react";
import type { Theme } from "@/lib/theme";
import { renderChat, renderCreate } from "./render";
import { renderTickets } from "./render-2";
import type { MockEntry } from "./types";

export type { MockEntry, ProductState } from "./types";

export const MOCKS: readonly MockEntry[] = [
  {
    id: "cv-found",
    no: "1-1",
    screen: "clone-chat",
    ps: "PS2",
    label: "会話：AI が前のチケットを 3 件見つけて引用した",
    ticket: "K-1000",
    leaf: "K-1014",
  },
  {
    id: "cv-draft",
    no: "1-2",
    screen: "clone-chat",
    ps: "PS2",
    label: "会話：見つけたチケットを元に、AI が似たチケットの案を出した",
    ticket: "K-1000",
    leaf: "K-1014",
  },
  {
    id: "cv-none",
    no: "1-3",
    screen: "clone-chat",
    ps: "PS2",
    label: "会話：似たチケットが見つからなかった",
    ticket: "K-1000",
    leaf: "K-1014",
  },
  {
    id: "cv-gone",
    no: "1-4",
    screen: "clone-chat",
    ps: "PS2",
    label: "会話：引用したチケットが消された・見られなくなった",
    ticket: "K-1000",
    leaf: "K-1014",
  },
  {
    id: "cv-pc",
    no: "1-5",
    screen: "clone-chat",
    ps: "PS0",
    label: "会話：PC がつながっていないので探せない",
    ticket: "K-1000",
    leaf: "K-1014",
  },
  {
    id: "cr-from",
    no: "2-1",
    screen: "tickets",
    ps: "PS2",
    label: "作る面：元にしたチケットの帯が付いた下書き",
    ticket: "K-1000",
    leaf: "K-1015",
  },
  {
    id: "rp-one",
    no: "3-1",
    screen: "tickets",
    ps: "PS2",
    label: "チケット一覧：繰り返しの気づきが 1 件",
    ticket: "K-1000",
    leaf: "K-1018",
  },
  {
    id: "rp-two",
    no: "3-2",
    screen: "tickets",
    ps: "PS2",
    label: "チケット一覧：繰り返しの気づきが 2 件",
    ticket: "K-1000",
    leaf: "K-1018",
  },
  {
    id: "rp-cut",
    no: "3-3",
    screen: "tickets",
    ps: "PS2",
    label: "作る面：気づきから切った下書き（「毎月月末の請求書」から）",
    ticket: "K-1000",
    leaf: "K-1018",
  },
  {
    id: "rp-skip",
    no: "3-4",
    screen: "tickets",
    ps: "PS2",
    label: "チケット一覧：今回は切らない を選んだ後（小さな知らせと元に戻す）",
    ticket: "K-1000",
    leaf: "K-1018",
  },
  {
    id: "rp-never",
    no: "3-5",
    screen: "tickets",
    ps: "PS2",
    label: "今後は出さない の確かめの小窓",
    ticket: "K-1000",
    leaf: "K-1018",
  },
  {
    id: "rp-failed",
    no: "3-6",
    screen: "tickets",
    ps: "PS2",
    label: "選んだが届かなかった（もう一度）",
    ticket: "K-1000",
    leaf: "K-1018",
  },
  {
    id: "del-confirm",
    no: "4-1",
    screen: "tickets",
    ps: "PS2",
    label: "チケットを消す確かめ：整理からも外れる 1 行",
    ticket: "K-1000",
    leaf: "K-1019",
  },
  {
    id: "sr-body",
    no: "5-1",
    screen: "tickets",
    ps: "PS2",
    label: "探す欄：本文の言葉で前のチケットが見つかった",
    ticket: "K-1000",
    leaf: "K-1021",
  },
  {
    id: "sr-none",
    no: "5-2",
    screen: "tickets",
    ps: "PS2",
    label: "探す欄：見つからなかった（題名・番号・本文で探した）",
    ticket: "K-1000",
    leaf: "K-1021",
  },
];

/** 1 つの状態。製品の時点を data-ps に出す（[id]/page.tsx は server なので、MOCKS の値はここで読む） */
export function MockView({ id, theme }: { id: string; theme: Theme }) {
  return <div data-ps={MOCKS.find((m) => m.id === id)?.ps}>{view(id, theme)}</div>;
}

function view(id: string, theme: Theme): ReactNode {
  if (id.startsWith("cv-")) return renderChat(id, theme);
  if (id === "cr-from" || id === "rp-cut") return renderCreate(id, theme);
  return renderTickets(id, theme);
}
