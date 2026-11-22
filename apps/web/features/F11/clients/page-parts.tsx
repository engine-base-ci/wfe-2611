"use client";
// 取引先のページの部品（キャンバス CuPage）：頭・札の並び・「いま」・チケット・決まり。値を受け取って描くだけ（口は呼ばない）。
//   決まり（右の札）は読んで並べるだけ（段 10 がナレッジのページに作り直し中・「決まりを足す」は押せない形）。
//   PC をつないでいない（ps="PS0"）あいだは、分身の案・分身の記録の所を「PC がつながると…」の押せない形にする
import { ChevronDown } from "lucide-react";
import type { ReactNode } from "react";
import { Badge, Button, Callout } from "@/components/k";
import { InertButton } from "@/features/F4/create-ticket/detail-head";
import { CLIENT_RULES, CONTACTS, G_EG, G_KR, TICKETS_OF_SEIKO, type GroupChip } from "./data";
import { Avatar, GroupTag } from "./parts";
import "./clients-page.css";
import "../choice.css";

export type ClientTab = "now" | "tickets" | "requests" | "rules" | "share";

const TABS: readonly { key: ClientTab; label: string; n?: number }[] = [
  { key: "now", label: "いま" },
  { key: "tickets", label: "チケット", n: 4 },
  { key: "requests", label: "依頼", n: 1 },
  { key: "rules", label: "決まり", n: 3 },
  { key: "share", label: "人と見せ方" },
];

export function ClientHead({
  tab,
  name = "セイコー株式会社",
  initial = "セ",
  groups = [G_EG, G_KR],
  meta = "保守契約 ・ 2024/04 から",
  owner = "高本",
  blank = false,
}: {
  tab: ClientTab;
  name?: string;
  initial?: string;
  groups?: readonly GroupChip[];
  meta?: string;
  owner?: string;
  /** 足したばかり（数字を出さない） */
  blank?: boolean;
}) {
  return (
    <header className="k-f11c-head">
      <div className="k-f11c-head-top">
        <Avatar initial={initial} />
        <div className="k-f11c-head-id">
          <h1 id="f11c-page-title">{name}</h1>
          {/* 塊ごとに並べて折り返す（「・」が行の頭に残らない） */}
          <p className="k-f11c-head-meta">
            <span>担当 {owner}</span>
            <span className="k-f11c-head-groups">
              担当グループ
              {groups.map((g) => (
                <GroupTag key={g.code} g={g} />
              ))}
            </span>
            <span>{meta}</span>
          </p>
        </div>
        <div className="k-f11c-head-acts">
          <Button variant="outlined" className="k-f11c-portal">
            クライアントの場所を見る
          </Button>
          <Button>＋ チケット</Button>
        </div>
      </div>
      <nav className="k-f11c-tabs" aria-label="取引先のページ">
        {TABS.map((t) => (
          <a key={t.key} className="k-f11c-tab" href="/clients/seiko" aria-current={t.key === tab ? "page" : undefined}>
            {t.label}
            {t.n !== undefined && !blank ? <span className="k-f11c-tab-n">{t.n}</span> : null}
          </a>
        ))}
      </nav>
    </header>
  );
}

const FLAG = (visible: boolean) => (
  <Badge tone={visible ? "progress" : "neutral"}>{visible ? "先方に見える" : "社内だけ"}</Badge>
);

/** 分身の案が出ないあいだ（PC なし）の押せない字 */
export function NeedPc({ children }: { children: ReactNode }) {
  return (
    <span className="k-f11c-needpc" aria-disabled="true" title="まだ使えません">
      {children}
    </span>
  );
}

function DoNow({ ps }: { ps: "PS0" | "PS2" }) {
  return (
    <section className="k-f11c-box" aria-labelledby="f11c-do">
      <h2 id="f11c-do" className="k-f11c-box-title">
        いまやること
      </h2>
      <ul className="k-f11c-todo">
        <li>
          <Badge tone="warning">依頼</Badge>
          <div className="k-f11c-todo-main">
            <b>12 月分の作業報告書もほしい</b>
            <span className="k-f11c-sub-text">
              鈴木 健太 様 ・ 今日 10:20 ・{" "}
              {ps === "PS2" ? "分身がチケットの案を作った" : <NeedPc>PC がつながると分身が案を出します</NeedPc>}
            </span>
          </div>
          <Button size="sm">さばく</Button>
        </li>
        <li>
          <Badge tone="progress">検収待ち</Badge>
          <div className="k-f11c-todo-main">
            <b>EG-128 11月分の請求書</b>
            <span className="k-f11c-sub-text">山田 様に確認をお願いした ・ 11/02 ・ 返事の期限 11/04</span>
          </div>
          <Button size="sm" variant="outlined">
            催促する
          </Button>
        </li>
        <li>
          <Badge tone="danger">期限</Badge>
          <div className="k-f11c-todo-main">
            <b>EG-126 保守更新の見積</b>
            <span className="k-f11c-sub-text">期限 11/05 ・ 確認中</span>
          </div>
          <Button size="sm" variant="outlined">
            開く
          </Button>
        </li>
      </ul>
    </section>
  );
}

function Recent({ ps }: { ps: "PS0" | "PS2" }) {
  const rows: { when: string; text: string; visible: boolean }[] = [
    { when: "今日 10:20", text: "鈴木 健太 様 が依頼を出した：「12 月分の作業報告書」", visible: true },
    { when: "11/02", text: "高本 が EG-128 の検収を頼んだ（成果物 1）", visible: true },
    ...(ps === "PS2"
      ? [{ when: "11/01", text: "高本のAI が EG-128 の請求書を作った（取引先の決まり 2 つを使った）", visible: false }]
      : []),
    { when: "10/28", text: "山田 花子 様 が「支払期日は月末締め翌月末で」と返事", visible: true },
  ];
  return (
    <section className="k-f11c-box" aria-labelledby="f11c-recent">
      <h2 id="f11c-recent" className="k-f11c-box-title">
        最近のやり取り
      </h2>
      <ul className="k-f11c-recent">
        {rows.map((r) => (
          <li key={r.when + r.text}>
            <time>{r.when}</time>
            <span>{r.text}</span>
            {FLAG(r.visible)}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function RulesBox({ canAdd = true }: { canAdd?: boolean }) {
  return (
    <section className="k-f11c-box" aria-labelledby="f11c-rules">
      <h2 id="f11c-rules" className="k-f11c-box-title">
        取引先の決まり <span className="k-f11c-sub-text">このチケットを扱うとき分身が守る</span>
      </h2>
      <ul className="k-f11c-rules">
        {CLIENT_RULES.map((r) => (
          <li key={r.mark}>
            <span className="k-f11c-sub-mark" aria-hidden="true">
              {r.mark}
            </span>
            {r.text}
          </li>
        ))}
      </ul>
      {canAdd ? <InertButton size="sm">＋ 決まりを足す</InertButton> : null}
    </section>
  );
}

function Aside() {
  return (
    <aside className="k-f11c-aside" aria-label="取引先の情報">
      <section className="k-f11c-box">
        <h2 className="k-f11c-box-title">社内で見える人</h2>
        <Button variant="outlined" size="sm" className="k-f11c-select">
          ワークスペースの全員 <ChevronDown size={12} aria-hidden="true" />
        </Button>
        <p className="k-f11c-sub-text">ワークスペースの既定どおり。この取引先だけ「担当グループだけ」にもできる</p>
      </section>
      <section className="k-f11c-box">
        <h2 className="k-f11c-box-title">担当グループ</h2>
        <p className="k-f11c-groups">
          <GroupTag g={G_EG} />
          <GroupTag g={G_KR} />
        </p>
        <InertButton size="sm">＋</InertButton>
        <p className="k-f11c-sub-text">チケットは今までどおり、そのグループの権限で見える</p>
      </section>
      <section className="k-f11c-box">
        <h2 className="k-f11c-box-title">先方の人</h2>
        <ul className="k-f11c-people-mini">
          {CONTACTS.map((c) => (
            <li key={c.mail}>
              <Avatar initial={c.initial} tone="plum" />
              <span>
                <b>{c.name}</b>
                <span className="k-f11c-sub-text">{[c.dept, c.use].filter(Boolean).join(" ・ ")}</span>
              </span>
              <Badge tone={c.invited ? "warning" : "success"}>{c.invited ? "招いていない" : "入っている"}</Badge>
            </li>
          ))}
        </ul>
      </section>
      <RulesBox />
      <KnowledgeBox />
    </aside>
  );
}

export function NowTab({ ps }: { ps: "PS0" | "PS2" }) {
  return (
    <div className="k-f11c-cols">
      <div className="k-f11c-main">
        <DoNow ps={ps} />
        <Recent ps={ps} />
      </div>
      <Aside />
    </div>
  );
}

export function TicketsTab() {
  return (
    <section className="k-f11c-box" aria-label="この取引先のチケット">
      <ul className="k-f11c-todo">
        {TICKETS_OF_SEIKO.map((t) => (
          <li key={t.no}>
            <span className="k-f11c-no">{t.no}</span>
            <div className="k-f11c-todo-main">
              <b>{t.title}</b>
              <span className="k-f11c-sub-text">期限 {t.due}</span>
            </div>
            <Badge tone={t.stage === "完了" ? "success" : t.stage === "承認待ち" ? "warning" : "progress"}>
              {t.stage}
            </Badge>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** 関わるナレッジのリンク（いまの右の列と、決まりのタブ。スマホは右の列を出さないので決まりのタブから辿る） */
function KnowledgeBox() {
  return (
    <section className="k-f11c-box">
      <h2 className="k-f11c-box-title">関わるナレッジ</h2>
      <p className="k-f11c-links">
        <a href="/knowledge">請求のルール</a>
        <a href="/knowledge">セイコー様 保守契約の範囲</a>
      </p>
    </section>
  );
}

export function RulesTab() {
  return (
    <div className="k-f11c-cols">
      <div className="k-f11c-main">
        <RulesBox />
        <Callout tone="info">決まりの作り直しは、ナレッジのページで進めています。ここでは読むだけです。</Callout>
        <KnowledgeBox />
      </div>
    </div>
  );
}

/** 足したばかりの取引先（チケット 0・依頼 0・先方の人なし） */
export function BlankNow() {
  return (
    <div className="k-f11c-cols">
      <div className="k-f11c-main">
        <section className="k-f11c-box k-f11c-blank" aria-label="はじめに">
          <h2 className="k-f11c-box-title">はじめに</h2>
          <ol>
            <li>先方の人を招く（「人と見せ方」から）</li>
            <li>この取引先のチケットを作る</li>
            <li>取引先の決まりを足す</li>
          </ol>
          <p className="k-f11c-sub-text">チケットも依頼も、まだありません。</p>
        </section>
      </div>
    </div>
  );
}
