"use client";
// 段 10b（チケットの整理）の会話の部品。分身との会話の中に出る「見つけたチケット」と「似たチケットの案」。
//   値を受け取って描くだけ（口は呼ばない）。会話の吹き出しと入力欄は見本の形（本物の会話の部品は段 6 が作り直し中）。
//   字は全部仮（キャンバスに絵が無い）。「グループ」と書く（部署と書かない）。
import { Bot } from "lucide-react";
import type { ReactNode } from "react";
import { Badge, Button, Callout, PageBody, PageHeader, TextArea, type BadgeTone } from "@/components/k";
import "./organize.css";

export interface FoundTicket {
  number: string;
  title: string;
  /** 状態の札の字と色 */
  state: string;
  tone: BadgeTone;
  /** 終えた日（「10/31」の形） */
  doneOn: string;
  group: string;
  /** 本文の短い抜き出し */
  excerpt: string;
  /** 消された・見られなくなった */
  gone?: boolean;
}

export interface DraftPoint {
  label: string;
  text: string;
  /** 元のチケットから変えた所 */
  changed?: boolean;
}

/** 会話の画面の外側（見出しの帯と、中身の並び） */
export function ChatPage({ children }: { children: ReactNode }) {
  return (
    <PageBody labelledBy="f9b-chat-title">
      <PageHeader id="f9b-chat-title" title="分身と話す" sub="高本 聖斗 のAI" />
      <div className="k-f9b-chat">{children}</div>
    </PageBody>
  );
}

/** 吹き出し。me＝自分の言葉（右寄せ）／それ以外は AI（左・顔は絵）。children は吹き出しの下に並ぶカードなど */
export function Message({ me, text, children }: { me?: boolean; text: ReactNode; children?: ReactNode }) {
  return (
    <div className="k-f9b-msg" data-me={me || undefined}>
      <span className="k-f9b-avatar" aria-hidden="true">
        {me ? "高" : <Bot size={14} />}
      </span>
      <div className="k-f9b-msg-main">
        <b className="k-f9b-who">{me ? "高本 聖斗" : "高本 聖斗のAI"}</b>
        <div className="k-f9b-bubble">
          <p>{text}</p>
        </div>
        {children}
      </div>
    </div>
  );
}

/** 見つけたチケットのカード 1 枚。消された・見られなくなったときは灰色で［開く］を押せない形 */
export function FoundCard({ t }: { t: FoundTicket }) {
  if (t.gone)
    return (
      <article className="k-f9b-card" data-gone aria-label={`${t.number} このチケットは見られなくなりました`}>
        <div className="k-f9b-card-head">
          <span className="k-f9b-card-no">{t.number}</span>
        </div>
        <h3 className="k-f9b-card-title">このチケットは見られなくなりました</h3>
        <p className="k-f9b-card-meta">消されたか、見られる人が変わりました</p>
        <div className="k-f9b-acts">
          <Button variant="outlined" size="sm" disabled aria-disabled="true">
            開く
          </Button>
        </div>
      </article>
    );
  return (
    <article className="k-f9b-card" aria-label={`${t.number} ${t.title}`}>
      <div className="k-f9b-card-head">
        <span className="k-f9b-card-no">{t.number}</span>
        <Badge tone={t.tone}>{t.state}</Badge>
      </div>
      <h3 className="k-f9b-card-title">{t.title}</h3>
      <p className="k-f9b-card-meta">
        終えた日 {t.doneOn} ・ グループ {t.group}
      </p>
      <blockquote className="k-f9b-card-quote">{t.excerpt}</blockquote>
      <div className="k-f9b-acts">
        <Button variant="outlined" size="sm">
          開く
        </Button>
        <Button size="sm">これを元に作る</Button>
      </div>
    </article>
  );
}

/** 見つけたチケットの並び（パソコンは横に並び、スマホは縦）と、検索の範囲の注記 */
export function FoundList({ items, note = true }: { items: readonly FoundTicket[]; note?: boolean }) {
  return (
    <>
      <div className="k-f9b-found" role="group" aria-label="見つけたチケット">
        {items.map((t) => (
          <FoundCard key={t.number} t={t} />
        ))}
      </div>
      {note ? <p className="k-f9b-note">見られるチケットだけから探しています</p> : null}
    </>
  );
}

/** 似たチケットの案のカード。元から変えた所に印を付ける */
export function DraftCard({
  title,
  points,
  from,
}: {
  title: string;
  points: readonly DraftPoint[];
  from: { number: string; title: string };
}) {
  return (
    <article className="k-f9b-card" data-kind="draft" aria-label={`似たチケットの案 ${title}`}>
      <div className="k-f9b-card-head">
        <Badge tone="ai">案</Badge>
        <span className="k-f9b-card-no">まだ作っていません</span>
      </div>
      <h3 className="k-f9b-card-title">{title}</h3>
      <ul className="k-f9b-points">
        {points.map((p) => (
          <li key={p.label}>
            <b>{p.label}</b>
            <span>{p.text}</span>
            {p.changed ? <Badge tone="warning">変えた所</Badge> : null}
          </li>
        ))}
      </ul>
      <p className="k-f9b-card-meta">
        元にしたチケット：{from.number} {from.title}
      </p>
      <div className="k-f9b-acts">
        <Button size="sm">作る面で開く</Button>
        <Button variant="outlined" size="sm">
          直してと言う
        </Button>
      </div>
    </article>
  );
}

/** 下の入力欄（見本の形）。disabled＝PC がつながっていない間は打てない */
export function ChatInput({ disabled }: { disabled?: boolean }) {
  return (
    <div className="k-f9b-input">
      <TextArea
        label={<span className="sr-only">分身に話す</span>}
        name="clone_message"
        placeholder={disabled ? "PC がつながると話せます" : "話しかける（例：先月と同じ請求書のチケットを切って）"}
        rows={1}
        disabled={disabled ?? false}
      />
      <Button size="sm" disabled={disabled ?? false}>
        送る
      </Button>
    </div>
  );
}

/** PC がつながっていないので探せない、の案内（PC をつなぐは押せない形） */
export function PcNotice() {
  return (
    <div className="k-f9b-pc">
      <Callout tone="info" title="PC がつながっていません">
        PC がつながると、前のチケットを探せます。
      </Callout>
      <Button variant="outlined" size="sm" disabled aria-disabled="true">
        PC をつなぐ
      </Button>
    </div>
  );
}
