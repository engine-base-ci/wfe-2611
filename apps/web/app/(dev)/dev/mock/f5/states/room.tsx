"use client";
// 段 6 の下絵（room の束）：分身の部屋（ようす・やったこと・話す）とチケットの右のパネル「高本のAI」。本番と同じ部品（features/F5/room/*）を決めた値で並べる。
//   1 つの id ＝ 1 つの状態。どの状態も 代表に聞くこと の勧め（★）の形（11＝数 3 つ・12＝タブ 3 つ＋ナレッジへ・14＝話すの芯だけ）。
//   ticket は その状態を本物にする画面の葉：room-＝K-755／done-＝K-756／talk-＝K-762／tk-talk-＝K-764
import type { ReactNode } from "react";
import { Band, Button } from "@/components/k";
import { DoneEmpty, DoneFailed, DoneLoading, RoomDone } from "@/features/F5/room/done";
import {
  PcClosed,
  PcNone,
  RoomFailed,
  RoomFirst,
  RoomLoading,
  RoomMobile,
  RoomOverview,
} from "@/features/F5/room/overview";
import { TalkBody, TalkNotice } from "@/features/F5/room/talk";
import { AiPanel, RunningBandTalk, StoppedBandTalk } from "@/features/F5/room/ticket-talk";
import type { Theme } from "@/lib/theme";
import type { MockEntry, MockGroup } from "../types";
import {
  CONVS,
  DONE_DAYS,
  DONE_STOPPED,
  DONE_SUMMARY,
  GROWTH,
  GROWTH_NEW,
  NEXT,
  NEXT_STOPPED,
  NOW,
  PANEL_PROGRESS,
  PANEL_TALK,
  PANEL_WORKING,
  TALK_LIST,
  TALK_PERMISSION,
  TALK_STOPPED,
  TALK_WORKING,
} from "./room-data";
import { ME, RoomMobilePage, RoomPage, TicketFrame } from "./room-pages";

// prettier-ignore
const ENTRIES: readonly MockEntry[] = [
  { id: "room-overview", screen: "ai-room", ps: "PS2", label: "部屋のようす：いま・このあと・あなたを待っている・育ち具合の数 3 つ（タブは ようす・話す・やったこと＋ナレッジへ）", ticket: "K-755" },
  { id: "room-idle", screen: "ai-room", ps: "PS2", label: "部屋のようす：いまは何もしていない（待っている物も無い）", ticket: "K-755" },
  { id: "room-stopped", screen: "ai-room", ps: "PS2", label: "部屋のようす：止まった 1 件があなたを待っている", ticket: "K-755" },
  { id: "room-pc-none", screen: "ai-room", ps: "PS0", label: "PC がまだ：PC をつなぐ案内・何もしていない（話すだけはできる）", ticket: "K-755" },
  { id: "room-pc-closed", screen: "ai-room", ps: "PS3", label: "PC が閉じている：お休み中・開けば続きを始める", ticket: "K-755" },
  { id: "room-loading", screen: "ai-room", ps: "PS2", label: "部屋を読み込んでいる", ticket: "K-755" },
  { id: "room-failed", screen: "ai-room", ps: "PS2", label: "部屋が読めなかった", ticket: "K-755" },
  { id: "room-mobile", screen: "ai-room", ps: "PS2", label: "スマホ：いまやっている・あなたを待っている・育ち具合を縦に積む", ticket: "K-755" },
  { id: "done-list", screen: "ai-room", ps: "PS2", label: "やったこと：札・期間・日ごとの行・行からチケットへ・書き出すは押せない形", ticket: "K-756" },
  { id: "done-filter-stopped", screen: "ai-room", ps: "PS2", label: "やったこと：「止まった」の札で絞った", ticket: "K-756" },
  { id: "done-empty", screen: "ai-room", ps: "PS2", label: "やったこと：まだ何もしていない（空）", ticket: "K-756" },
  { id: "done-empty-filter", screen: "ai-room", ps: "PS2", label: "やったこと：札で絞ったら 0 件", ticket: "K-756" },
  { id: "done-loading", screen: "ai-room", ps: "PS2", label: "やったこと：読み込んでいる", ticket: "K-756" },
  { id: "done-failed", screen: "ai-room", ps: "PS2", label: "やったこと：読めなかった", ticket: "K-756" },
  { id: "talk-list", screen: "ai-room", ps: "PS2", label: "話す：会話を選ぶ・吹き出し・書く欄（添付と許可は押せない形）", ticket: "K-762" },
  { id: "talk-new", screen: "ai-room", ps: "PS2", label: "話す：＋新しく話す を押した（まだ何も話していない）", ticket: "K-762" },
  { id: "talk-sending", screen: "ai-room", ps: "PS2", label: "話す：言葉を送っている（送るが処理中）", ticket: "K-762" },
  { id: "talk-working", screen: "ai-room", ps: "PS2", label: "話す：AI が作業中（作業中の 1 行と止める）", ticket: "K-762" },
  { id: "talk-stopped", screen: "ai-room", ps: "PS2", label: "話す：止めた後（止まった理由＝あなたが止めた）", ticket: "K-762" },
  { id: "talk-stopped-pc", screen: "ai-room", ps: "PS3", label: "話す：PC が閉じて止まった（理由と、開けば続けられること）", ticket: "K-762" },
  { id: "talk-permission", screen: "ai-room", ps: "PS2", label: "話す：AI が許可を求め、自動で断った 1 行", ticket: "K-762" },
  { id: "talk-pc-none", screen: "ai-room", ps: "PS0", label: "話す：PC がまだ（PC をつなぐ案内・書く欄は書けない）", ticket: "K-762" },
  { id: "tk-talk-panel", screen: "tickets", ps: "PS2", label: "チケットの右のパネル：「高本のAI」タブの会話", ticket: "K-764" },
  { id: "tk-talk-empty", screen: "tickets", ps: "PS2", label: "チケットの右のパネル：まだ話していない", ticket: "K-764" },
  { id: "tk-talk-working", screen: "tickets", ps: "PS2", label: "チケットの右のパネル：AI が作業中（止める）", ticket: "K-764" },
  { id: "tk-talk-band-running", screen: "tickets", ps: "PS2", label: "帯の［AI と話す］を押した：作っている途中の相談", ticket: "K-764" },
  { id: "tk-talk-band-stopped", screen: "tickets", ps: "PS2", label: "帯の［直し方を AI に伝える］を押した：止まった後の直し方", ticket: "K-764" },
  { id: "tk-talk-pc-none", screen: "tickets", ps: "PS0", label: "チケットの右のパネル：PC がまだ（話せない案内）", ticket: "K-764" },
];

const NO_WAIT = { approvals: 0, stopped: 0 } as const;
const NO_CONV = [] as const;
const noop = (): ReactNode => null;

function talk(entries: Parameters<typeof TalkBody>[0]["entries"], composer: Parameters<typeof TalkBody>[0]["composer"], rest?: Partial<Parameters<typeof TalkBody>[0]>): ReactNode {
  return <TalkBody name={`${ME}のAI`} convs={CONVS} current="c1" entries={entries} composer={composer} {...rest} />;
}

function view(id: string, theme: Theme): ReactNode {
  switch (id) {
    case "room-overview":
      return (
        <RoomPage theme={theme} ps="PS2" tab="now">
          <RoomOverview now={NOW} next={NEXT} waiting={{ approvals: 3, stopped: 1 }} growth={GROWTH} />
        </RoomPage>
      );
    case "room-idle":
      return (
        <RoomPage theme={theme} ps="PS2" tab="now">
          <RoomOverview now={null} next={[]} waiting={NO_WAIT} growth={GROWTH} />
        </RoomPage>
      );
    case "room-stopped":
      return (
        <RoomPage theme={theme} ps="PS2" tab="now">
          <RoomOverview now={null} next={NEXT_STOPPED} waiting={{ approvals: 0, stopped: 1 }} growth={GROWTH} />
        </RoomPage>
      );
    case "room-pc-none":
      return (
        <RoomPage theme={theme} ps="PS0" tab="now">
          <PcNone />
          <RoomFirst />
        </RoomPage>
      );
    case "room-pc-closed":
      return (
        <RoomPage theme={theme} ps="PS3" tab="now">
          <PcClosed />
          <RoomOverview now={null} next={NEXT} waiting={{ approvals: 3, stopped: 0 }} growth={GROWTH} asleep />
        </RoomPage>
      );
    case "room-loading":
      return (
        <RoomPage theme={theme} ps="PS2" tab="now">
          <RoomLoading />
        </RoomPage>
      );
    case "room-failed":
      return (
        <RoomPage theme={theme} ps="PS2" tab="now">
          <RoomFailed />
        </RoomPage>
      );
    case "room-mobile":
      return (
        <RoomMobilePage theme={theme}>
          <RoomMobile now={NOW} waiting={{ approvals: 3, stopped: 0 }} growth={GROWTH} />
        </RoomMobilePage>
      );
    case "done-list":
      return (
        <RoomPage theme={theme} ps="PS2" tab="done">
          <RoomDone days={DONE_DAYS} summary={DONE_SUMMARY} />
        </RoomPage>
      );
    case "done-filter-stopped":
      return (
        <RoomPage theme={theme} ps="PS2" tab="done">
          <RoomDone days={DONE_STOPPED} filter="stopped" />
        </RoomPage>
      );
    case "done-empty":
      return (
        <RoomPage theme={theme} ps="PS2" tab="done">
          <DoneEmpty />
        </RoomPage>
      );
    case "done-empty-filter":
      return (
        <RoomPage theme={theme} ps="PS2" tab="done">
          <DoneEmpty filter="stopped" />
        </RoomPage>
      );
    case "done-loading":
      return (
        <RoomPage theme={theme} ps="PS2" tab="done">
          <DoneLoading />
        </RoomPage>
      );
    case "done-failed":
      return (
        <RoomPage theme={theme} ps="PS2" tab="done">
          <DoneFailed />
        </RoomPage>
      );
    case "talk-list":
      return (
        <RoomPage theme={theme} ps="PS2" tab="talk">
          {talk(TALK_LIST, { quota: "5 時間の枠 32%" })}
        </RoomPage>
      );
    case "talk-new":
      return (
        <RoomPage theme={theme} ps="PS2" tab="talk">
          {talk([], {}, { current: null })}
        </RoomPage>
      );
    case "talk-sending":
      return (
        <RoomPage theme={theme} ps="PS2" tab="talk">
          {talk(TALK_LIST, { text: "セイコー様の更新案の下書きを作って", mode: "sending" })}
        </RoomPage>
      );
    case "talk-working":
      return (
        <RoomPage theme={theme} ps="PS2" tab="talk">
          {talk(TALK_WORKING, { mode: "working" })}
        </RoomPage>
      );
    case "talk-stopped":
      return (
        <RoomPage theme={theme} ps="PS2" tab="talk">
          {talk(TALK_STOPPED, {}, {
            notice: (
              <TalkNotice tone="info" title="止まりました">
                止まった理由：あなたが止めました。続けるには、言葉を書いて送ってください
              </TalkNotice>
            ),
          })}
        </RoomPage>
      );
    case "talk-stopped-pc":
      return (
        <RoomPage theme={theme} ps="PS3" tab="talk">
          {talk(TALK_WORKING.slice(0, -1), { mode: "no-pc", offPlaceholder: "PC を開くと話せます" }, {
            notice: (
              <TalkNotice tone="danger" title="AI が止まりました">
                止まった理由：PC が閉じました。高本の MacBook を開くと、続きから話せます。送った言葉は残っています
              </TalkNotice>
            ),
          })}
        </RoomPage>
      );
    case "talk-permission":
      return (
        <RoomPage theme={theme} ps="PS2" tab="talk">
          {talk(TALK_PERMISSION, {})}
        </RoomPage>
      );
    case "talk-pc-none":
      return (
        <RoomPage theme={theme} ps="PS0" tab="talk">
          <PcNone />
          <TalkBody name={`${ME}のAI`} convs={NO_CONV} current={null} entries={[]} composer={{ mode: "no-pc" }} />
        </RoomPage>
      );
    case "tk-talk-panel":
      return (
        <TicketFrame theme={theme} ps="PS2" count={1} panel={<AiPanel ticket="EG-128" entries={PANEL_TALK} composer={{ quota: "5 時間の枠 32%" }} />} />
      );
    case "tk-talk-empty":
      return <TicketFrame theme={theme} ps="PS2" panel={<AiPanel ticket="EG-128" entries={[]} composer={{}} />} />;
    case "tk-talk-working":
      return (
        <TicketFrame theme={theme} ps="PS2" panel={<AiPanel ticket="EG-128" entries={PANEL_WORKING} composer={{ mode: "working" }} />} />
      );
    case "tk-talk-band-running":
      return (
        <TicketFrame
          theme={theme}
          ps="PS2"
          band={<RunningBandTalk name={ME} sub="開始 10:42 ・ 3 分" line="見積の金額を確かめています" />}
          panel={<AiPanel ticket="EG-128" entries={PANEL_PROGRESS} composer={{}} />}
        />
      );
    case "tk-talk-band-stopped":
      return (
        <TicketFrame
          theme={theme}
          ps="PS2"
          band={<StoppedBandTalk name={ME} reason="先方の宛名が本文に無く、請求書を作れませんでした" />}
          panel={
            <AiPanel
              ticket="EG-128"
              entries={[]}
              composer={{ text: "宛名は経理部 山田様です。この宛名で作り直してください" }}
            />
          }
        />
      );
    case "tk-talk-pc-none":
      return (
        <TicketFrame
          theme={theme}
          ps="PS0"
          band={<Band tone="wait" title="PC がまだつながっていません" sub="PC をつなぐと、AI に任せたり話したりできます" acts={<Button variant="outlined">PC をつなぐ</Button>} />}
          panel={<AiPanel ticket="EG-128" entries={[]} composer={{}} noPc />}
        />
      );
    default:
      return noop();
  }
}

export const ROOM: MockGroup = {
  entries: ENTRIES,
  view: (id, theme) => (ENTRIES.some((e) => e.id === id) ? view(id, theme) : null),
};
