"use client";
// チケットの右のパネル「〈名〉のAI」タブ（K-764・キャンバス StAiPanel）と、帯の［AI と話す］［直し方を AI に伝える］。
//   そのチケットのことだけを話す（呼んだ人の権限の中だけ読む・やり取りの書き込みも読んでいる）。キャンバスの「区画」「確認をやり直す」「業務の型」
//   「本文を直す案」は古い物（段 5・10・K-59 の持ち物）なので出さない。会話の部品は talk.tsx と同じ（分身の部屋の「話す」と同じ形）
import { Bot } from "lucide-react";
import type { ReactNode } from "react";
import { Band, BandLine, Button, Callout } from "@/components/k";
import { InertButton } from "@/features/F4/create-ticket/detail-head";
import { ChatComposer, Thread, type ComposerMode, type Entry } from "./talk";
import "./room.css";

/** パネルのタブ（属性・やり取り・〈名〉のAI）。ここでは「〈名〉のAI」が選ばれた形 */
export function AiPanelTabs({ me, count }: { me: string; count?: number }) {
  return (
    <nav aria-label="パネルのタブ" className="k-detail-tabs">
      <button type="button">属性</button>
      <button type="button">
        やり取り
        {count ? (
          <span className="k-talk-count" aria-label={`まだ読んでいない書き込み ${count} 件`}>
            {count}
          </span>
        ) : null}
      </button>
      <button type="button" aria-current="page">
        <Bot size={14} aria-hidden="true" />
        {`${me}のAI`}
      </button>
    </nav>
  );
}

export interface PanelProps {
  /** 「EG-128」など。上の 1 行と「見ている：…」に出す */
  ticket: string;
  entries: readonly Entry[];
  composer: { text?: string; mode?: ComposerMode; quota?: string };
  /** PC がまだ（PS0）：話せない案内を出す */
  noPc?: boolean;
  /** 止まった・失敗 などの帯（書く欄の上） */
  notice?: ReactNode;
}

export function AiPanel({ ticket, entries, composer, noPc = false, notice }: PanelProps) {
  return (
    <div className="k-room-panel" role="region" aria-label="AI と話す">
      <p className="k-room-aside">{`${ticket} のことを話します ・ やり取りの書き込みも読んでいます`}</p>
      <div className="k-room-panel-thread">
        {entries.length === 0 ? (
          <p className="k-room-note">まだ話していません。このチケットで困っていることや、直したいことを書いてください</p>
        ) : (
          <Thread entries={entries} />
        )}
      </div>
      {noPc ? (
        <Callout tone="warn" title="PC がまだつながっていません">
          話すにも PC が要ります。PC をつなぐと、このチケットのことを話せます
        </Callout>
      ) : null}
      {notice}
      <p className="k-room-looking">{`見ている：${ticket} 本文`}</p>
      <ChatComposer
        {...composer}
        mode={noPc ? "no-pc" : (composer.mode ?? "idle")}
        placeholder="このチケットのことを話す"
      />
    </div>
  );
}

/** 帯「AI に任せる」の作っています：［AI と話す］が押せる（止めるは K-734 の部品） */
export function RunningBandTalk({ name, sub, line }: { name: string; sub: string; line?: string }) {
  return (
    <Band
      tone="info"
      title={`${name}のAI が作っています`}
      sub={sub}
      acts={
        <>
          <Button variant="outlined">AI と話す</Button>
          <Button variant="outlined">止める</Button>
        </>
      }
    >
      {line ? <BandLine>{line}</BandLine> : null}
    </Band>
  );
}

/** 帯「AI に任せる」の止まった：［直し方を AI に伝える］が押せる（自分で直すは段 8 の物なので押せない形） */
export function StoppedBandTalk({ name, reason }: { name: string; reason: string }) {
  return (
    <Band
      tone="danger"
      role="alert"
      title={`${name}のAI が止まりました`}
      acts={
        <>
          <Button variant="primary">直し方を AI に伝える</Button>
          <InertButton>自分で直す</InertButton>
        </>
      }
    >
      <BandLine>{reason}</BandLine>
    </Band>
  );
}
