"use client";
// v1.0.5 下絵 v105-claude-cards（係 cd1）：Claude の会話の中のカードの状態を、cards/ の下から集める。
//   係はこのファイルを触らない。カードごとに 2 つのファイルを cards/ に置けば、ここが集める：
//     cards/<カード>.mocks.ts … 名前が MOCKS で終わる配列を export（行は { id, card, label, ticket, note, user, reply } の順。
//                               任意で tool（カードを出した道具の名前）・mode（"fullscreen" なら広い器で撮る）。1 つの id ＝ 1 つの状態・id は全部のカードで重ねない）
//     cards/<カード>.tsx      … 名前が MockView で終わる部品（({ id }) を受け、Frame（../frame）で包んだカードを返す）か、
//                               名前が Card で終わる部品（({ id }) を受け、カードだけを返す → [id] の頁が行の user・reply・tool・mode で Frame に包む）を export
//   <カード> はファイルの名前（行の card は 1 つのファイルの中で分けてよい：confirm-log の confirm／log）
//   集め方は webpack の require.context（next dev・next build は webpack）。並びはファイルの名前の順、カードの中は MOCKS の順。
//   このファイルは client（"use client" のカードの部品をサーバーの側から数えると中身が見えないため）。[id] の頁は MockStage を置くだけ
import type { ComponentType } from "react";
import { Frame } from "./frame";

export interface MockRow {
  id: string;
  card: string;
  label: string;
  ticket: string;
  note: string;
  user: string;
  reply: string;
  tool?: string;
  mode?: "inline" | "fullscreen";
}

export interface CardView {
  View: ComponentType<{ id: string }>;
  /** true＝部品が自分で Frame に包む（MockView）。false＝[id] の頁が包む（Card） */
  framed: boolean;
}

interface CardModule {
  card: string;
  rows: readonly MockRow[];
  view: CardView | undefined;
}

interface WebpackContext {
  keys(): string[];
  (key: string): Record<string, unknown>;
}
declare const require: { context(dir: string, deep: boolean, re: RegExp): WebpackContext };

const rowsCtx = require.context("./cards", false, /^\.\/[a-z0-9-]+\.mocks\.ts$/);
const viewsCtx = require.context("./cards", false, /^\.\/[a-z0-9-]+\.tsx$/);

function isRow(v: unknown): v is MockRow {
  if (typeof v !== "object" || v === null) return false;
  const r = v as Record<string, unknown>;
  return ["id", "card", "label", "ticket", "note", "user", "reply"].every((k) => typeof r[k] === "string");
}

function rowsOf(mod: Record<string, unknown>, file: string): readonly MockRow[] {
  const found = Object.entries(mod).find(([name, v]) => name.endsWith("MOCKS") && Array.isArray(v));
  if (!found) throw new Error(`${file}：名前が MOCKS で終わる配列がありません`);
  const list = found[1] as unknown[];
  const bad = list.findIndex((v) => !isRow(v));
  if (bad >= 0) throw new Error(`${file}：${bad + 1} 行目の形が違います（id・card・label・ticket・note・user・reply は字）`);
  return list as MockRow[];
}

function viewOf(card: string): CardView | undefined {
  const key = `./${card}.tsx`;
  if (!viewsCtx.keys().includes(key)) return undefined;
  const exports = Object.entries(viewsCtx(key)).filter(([, v]) => typeof v === "function");
  const framed = exports.find(([name]) => name.endsWith("MockView"));
  if (framed) return { View: framed[1] as ComponentType<{ id: string }>, framed: true };
  const bare = exports.find(([name]) => name.endsWith("Card"));
  return bare ? { View: bare[1] as ComponentType<{ id: string }>, framed: false } : undefined;
}

const CARDS: readonly CardModule[] = rowsCtx
  .keys()
  .sort()
  .map((key) => {
    const card = key.replace(/^\.\//, "").replace(/\.mocks\.ts$/, "");
    return { card, rows: rowsOf(rowsCtx(key), key), view: viewOf(card) };
  });

export const MOCKS: readonly MockRow[] = CARDS.flatMap((c) => c.rows);

const dup = MOCKS.map((m) => m.id).find((id, i, all) => all.indexOf(id) !== i);
if (dup) throw new Error(`id が重なっています：${dup}（id は全部のカードで 1 つだけ）`);

/** カードの名前 → 状態の並び（索引の頁の見出しに使う） */
export const CARD_GROUPS: readonly { card: string; rows: readonly MockRow[]; hasView: boolean }[] = CARDS.map((c) => ({
  card: c.card,
  rows: c.rows,
  hasView: c.view !== undefined,
}));

/** 1 つの状態の行と部品。無い id は null・部品がまだ無いカードは view が undefined */
export function viewFor(id: string): { row: MockRow; view: CardView | undefined } | null {
  for (const c of CARDS) {
    const row = c.rows.find((r) => r.id === id);
    if (row) return { row, view: c.view };
  }
  return null;
}

/** 1 つの状態を 幅 約 700 と 375（全画面の形は 広い と 375）で並べる。theme を渡すと枠の見た目を固定（無ければ頁の見た目に従う） */
export function MockStage({ id, theme }: { id: string; theme?: "light" | "dark" | undefined }) {
  const found = viewFor(id);
  if (!found) return <p>この状態はありません：{id}</p>;
  const { row, view } = found;
  if (!view) return <p>このカードの部品がまだありません：{row.card}</p>;
  const { View, framed } = view;
  const card = framed ? (
    <View id={id} />
  ) : (
    <Frame user={row.user} reply={row.reply} tool={row.tool} mode={row.mode}>
      <View id={id} />
    </Frame>
  );
  const widths = row.mode === "fullscreen" ? (["wide", "375"] as const) : (["700", "375"] as const);
  return (
    <main className="k-root ccw-stage" data-mock={id}>
      {widths.map((w) => (
        <div key={w} className="ccw" data-w={w} data-theme={theme}>
          <span className="ccw-cap">{w === "wide" ? "全画面（web・デスクトップ）" : `会話の幅 ${w}`}</span>
          {card}
        </div>
      ))}
    </main>
  );
}
