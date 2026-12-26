// まだ無い画面 36 個の下絵で使う、並べ方の部品（K-2000）。見た目だけ（口を呼ばない・状態を持たない）。値は v2.css（--k-* だけ）。
//   ボタン・札・表・タブ・小窓・知らせ・入力は components/k の部品を使う。ここに在るのは、それらを並べる箱だけ。
//   同じ並べ方を画面ごとに書かない（写しの検査 ci/dup-check.json）。足りない箱はここに足す（K-2000 の持ち物）
import type { ReactNode } from "react";
import { Badge, type BadgeTone } from "@/components/k";
import "./v2.css";

export type V2Tone = "warning" | "danger" | "success" | "ai" | "quiet";

/** 縦に積む（間：sm 8・md 16・lg 32 相当のトークン） */
export function Stack({ gap = "md", children }: { gap?: "sm" | "md" | "lg"; children: ReactNode }) {
  return (
    <div className="k-v2-stack" data-gap={gap}>
      {children}
    </div>
  );
}

/** 等幅の列（広い幅 2〜4 列・1023 以下は 2 列・767 以下は 1 列） */
export function Grid({ cols = 2, children }: { cols?: 2 | 3 | 4; children: ReactNode }) {
  return (
    <div className="k-v2-grid" data-cols={cols}>
      {children}
    </div>
  );
}

/** 本文と横の欄（2:1・1023 以下は縦に積む） */
export function Split({ main, side }: { main: ReactNode; side: ReactNode }) {
  return (
    <div className="k-v2-split">
      <div className="k-v2-stack">{main}</div>
      <div className="k-v2-stack">{side}</div>
    </div>
  );
}

/** 枠の箱。題（h3）・右の操作・中身 */
export function Card({
  title,
  acts,
  tone,
  label,
  children,
}: {
  title?: ReactNode;
  acts?: ReactNode;
  tone?: V2Tone;
  /** 題が無い箱の読み上げの名前 */
  label?: string;
  children?: ReactNode;
}) {
  return (
    <section className="k-v2-card" data-tone={tone} aria-label={label}>
      {title || acts ? (
        <div className="k-v2-card-head">
          {title ? <h3 className="k-v2-card-title">{title}</h3> : <span />}
          {acts ? <div className="k-v2-card-acts">{acts}</div> : null}
        </div>
      ) : null}
      {children}
    </section>
  );
}

/** 補足の小さい字（灰） */
export function Note({ children }: { children: ReactNode }) {
  return <p className="k-v2-note">{children}</p>;
}

/** 本文の字 */
export function Text({ children }: { children: ReactNode }) {
  return <p className="k-v2-text">{children}</p>;
}

/** 数の札（名前・大きい数・補足） */
export function Stat({
  label,
  value,
  note,
  tone,
}: {
  label: ReactNode;
  value: ReactNode;
  note?: ReactNode;
  tone?: "danger" | "success" | "warning";
}) {
  return (
    <div className="k-v2-stat" data-tone={tone}>
      <span className="k-v2-stat-label">{label}</span>
      <span className="k-v2-stat-value">{value}</span>
      {note ? <span className="k-v2-note">{note}</span> : null}
    </div>
  );
}

/** 進みの棒（0〜max）。左に名前・右に数の字 */
export function Meter({
  label,
  value,
  max = 100,
  text,
  tone,
}: {
  label: string;
  value: number;
  max?: number;
  /** 右に出す字（例「62%」「¥620 万 / ¥1,000 万」） */
  text?: ReactNode;
  tone?: "danger" | "success" | "warning";
}) {
  return (
    <div className="k-v2-meter" data-tone={tone}>
      <div className="k-v2-meter-row">
        <span>{label}</span>
        {text ? <span>{text}</span> : null}
      </div>
      <progress value={value} max={max} aria-label={label} />
    </div>
  );
}

/** 名前と値の並び（dl） */
export function KV({ items }: { items: readonly { k: ReactNode; v: ReactNode }[] }) {
  return (
    <dl className="k-v2-kv">
      {items.map((it, i) => (
        <div key={i} className="k-v2-kv-pair" role="presentation">
          <dt>{it.k}</dt>
          <dd>{it.v}</dd>
        </div>
      ))}
    </dl>
  );
}

/** 行の並び（枠つき・行の間に線） */
export function List({ label, children }: { label: string; children: ReactNode }) {
  return (
    <ul className="k-v2-list" aria-label={label}>
      {children}
    </ul>
  );
}

/** 行：左の印・題と補足・右の札や操作 */
export function Item({
  lead,
  title,
  note,
  side,
  tone,
  current = false,
}: {
  lead?: ReactNode;
  title: ReactNode;
  note?: ReactNode;
  side?: ReactNode;
  tone?: "danger" | "warning" | "quiet";
  /** いま開いている行（左の縦線と薄い面） */
  current?: boolean;
}) {
  return (
    <li className="k-v2-item" data-tone={tone} aria-current={current ? "true" : undefined}>
      <span className="k-v2-item-lead">{lead}</span>
      <div className="k-v2-item-main">
        <span className="k-v2-item-title">{title}</span>
        {note ? <span className="k-v2-note">{note}</span> : null}
      </div>
      {side ? <div className="k-v2-item-side">{side}</div> : <span />}
    </li>
  );
}

/** 道具の帯（左に絞り込み・右に操作。狭い幅は折り返す） */
export function Bar({ left, right }: { left?: ReactNode; right?: ReactNode }) {
  return (
    <div className="k-v2-bar">
      <div>{left}</div>
      <div>{right}</div>
    </div>
  );
}

/** カンバン（列は横に並び、箱の中で横に流れる。頁は横にはみ出さない） */
export function Board({
  label,
  columns,
}: {
  label: string;
  columns: readonly { key: string; title: ReactNode; count?: number; children: ReactNode }[];
}) {
  return (
    <div className="k-v2-board" role="group" aria-label={label} tabIndex={0}>
      {columns.map((c) => (
        <section key={c.key} className="k-v2-board-col">
          <div className="k-v2-board-head">
            <span>{c.title}</span>
            {c.count !== undefined ? <span>{c.count}</span> : null}
          </div>
          {c.children}
        </section>
      ))}
    </div>
  );
}

/** 手順の並び（済み・今・これから） */
export function Steps({ items, now }: { items: readonly string[]; now: number }) {
  return (
    <ol className="k-v2-steps">
      {items.map((s, i) => (
        <li
          key={s}
          data-at={i < now ? "done" : i === now ? "now" : "next"}
          aria-current={i === now ? "step" : undefined}
        >
          {`${i + 1}. ${s}`}
        </li>
      ))}
    </ol>
  );
}

/** 外枠なしの画面の、真ん中の細い箱（ログインの外の画面） */
export function Center({ children }: { children: ReactNode }) {
  return <main className="k-root k-v2-center">{children}</main>;
}

/** 意味の色の札（色と字を 1 組で受ける）。進み・結果などの意味の色に使う。チケットの状態・種別・優先度の色（ColorTag）には使わない */
export function ToneBadge({ of }: { of: { tone: BadgeTone; label: ReactNode } }) {
  return <Badge tone={of.tone}>{of.label}</Badge>;
}
