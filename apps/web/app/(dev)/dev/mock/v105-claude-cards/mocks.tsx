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
import { WEB_ENV } from "@/lib/env";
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
  if (bad >= 0)
    throw new Error(`${file}：${bad + 1} 行目の形が違います（id・card・label・ticket・note・user・reply は字）`);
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

export const MOCK_ROWS: readonly MockRow[] = CARDS.flatMap((c) => c.rows);

const dup = MOCK_ROWS.map((m) => m.id).find((id, i, all) => all.indexOf(id) !== i);
if (dup) throw new Error(`id が重なっています：${dup}（id は全部のカードで 1 つだけ）`);

/** カードの名前 → 状態の並び（索引の頁の見出しに使う） */

// 機械が字で読む状態の一覧（canvas_field_gate・mockshot）。cards/*.mocks.ts の行と同じ id・ticket（下で食い違いを止める）
// prettier-ignore
export const MOCKS = [
  { id: "cf-create", label: "作るの確かめ：普通（Claude の下書き）", ticket: "K-1521" },
  { id: "cf-redrafted", label: "作るの確かめ：会話で直した後（直した所に印）", ticket: "K-1521" },
  { id: "cf-update", label: "更新の確かめ：普通（前 → 後）", ticket: "K-1521" },
  { id: "cf-handoff", label: "渡すの確かめ：普通（相手・一言）", ticket: "K-1521" },
  { id: "cf-loading", label: "確かめ：読み込み中", ticket: "K-1521" },
  { id: "cf-sending", label: "確かめ：押した後・送っている間", ticket: "K-1521" },
  { id: "cf-created", label: "作った後（送った後）", ticket: "K-1521" },
  { id: "cf-updated", label: "直した後（送った後）", ticket: "K-1521" },
  { id: "cf-handed", label: "渡した後（返事待ち）", ticket: "K-1521" },
  { id: "cf-nochange", label: "更新の確かめ：空（変わる所が無い）", ticket: "K-1521" },
  { id: "cf-invalid", label: "作るの確かめ：エラー（期限が過ぎた日・題名が空）", ticket: "K-1521" },
  { id: "cf-conflict", label: "更新の確かめ：エラー（先に別の人が直した）", ticket: "K-1521" },
  { id: "cf-send-error", label: "確かめ：エラー（送れなかった）", ticket: "K-1521" },
  { id: "cf-notfound", label: "渡すの確かめ：エラー（チケットが開けない）", ticket: "K-1521" },
  { id: "cf-off-target", label: "渡すの確かめ：押せない（相手が受け取れない）", ticket: "K-1521" },
  { id: "cf-off-role", label: "確かめ：押せない（役割・閲覧のみ）", ticket: "K-1521" },
  { id: "cf-off-plan", label: "確かめ：押せない（プラン）", ticket: "K-1521" },
  { id: "cf-auth", label: "確かめ：ログインが切れた", ticket: "K-1521" },
  { id: "lg-recent", label: "記録：普通（管理者・会社全体・今日）", ticket: "K-1523" },
  { id: "lg-ticket", label: "記録：1 本のチケットの記録", ticket: "K-1523" },
  { id: "lg-member", label: "記録：メンバー（自分の操作と見られるチケットだけ・会社全体は灰）", ticket: "K-1523" },
  { id: "lg-loading", label: "記録：読み込み中", ticket: "K-1523" },
  { id: "lg-nothing", label: "記録：空（まだ記録が無い）", ticket: "K-1523" },
  { id: "lg-error", label: "記録：エラー（読み込めない）", ticket: "K-1523" },
  { id: "lg-off-plan", label: "記録：押せない（プラン）", ticket: "K-1523" },
  { id: "lg-auth", label: "記録：ログインが切れた", ticket: "K-1523" },
  { id: "lg-full", label: "記録：横の面・全画面の形（対象は番号のボタン）", ticket: "K-1523" },
  { id: "list-normal", label: "一覧：普通（自分が担当・5 件を表示・ほかにもあります）", ticket: "K-1519" },
  { id: "list-picked", label: "一覧：行を選んだ後（会話に送った）", ticket: "K-1519" },
  { id: "list-loading", label: "一覧：読み込み中", ticket: "K-1519" },
  { id: "list-empty", label: "一覧：空（チケットがまだ無い）", ticket: "K-1519" },
  { id: "list-nohit", label: "一覧：空（条件に合う物が 0 件）", ticket: "K-1519" },
  { id: "list-error", label: "一覧：エラー（読み込めない）", ticket: "K-1519" },
  { id: "list-plan", label: "一覧：押せない（プラン）", ticket: "K-1519" },
  { id: "list-auth", label: "一覧：ログインが切れた", ticket: "K-1519" },
  { id: "list-full", label: "一覧：全画面の形（web・デスクトップ）", ticket: "K-1519" },
  { id: "one-normal", label: "1 本：普通（作業中）", ticket: "K-1520" },
  { id: "one-sent", label: "1 本：送った後（会話に送った）", ticket: "K-1520" },
  { id: "one-loading", label: "1 本：読み込み中", ticket: "K-1520" },
  { id: "one-notfound", label: "1 本：空（開けない：消された・見る権限が無い）", ticket: "K-1520" },
  { id: "one-error", label: "1 本：エラー（読み込めない）", ticket: "K-1520" },
  { id: "one-viewer", label: "1 本：押せない（役割・閲覧のみ）", ticket: "K-1520" },
  { id: "one-plan", label: "1 本：押せない（プラン）", ticket: "K-1520" },
  { id: "one-busy", label: "1 本：押せない（もう Claude が進めている）", ticket: "K-1520" },
  { id: "one-done", label: "1 本：押せない（完了）", ticket: "K-1520" },
  { id: "one-auth", label: "1 本：ログインが切れた", ticket: "K-1520" },
  { id: "run-loading", label: "実行の進み：読み込み中", ticket: "K-1522" },
  { id: "run-before", label: "実行の進み：普通（始める前）", ticket: "K-1522" },
  { id: "run-sent", label: "実行の進み：送った後（始まるのを待つ）", ticket: "K-1522" },
  { id: "run-running", label: "実行の進み：進んでいる", ticket: "K-1522" },
  { id: "run-asking", label: "実行の進み：Claude が会話で聞いている", ticket: "K-1522" },
  { id: "run-stop-confirm", label: "実行の進み：止めるの確かめ", ticket: "K-1522" },
  { id: "run-stopped", label: "実行の進み：止めた（送った後）", ticket: "K-1522" },
  { id: "run-failed", label: "実行の進み：エラー（10 分記録が届かない）", ticket: "K-1522" },
  { id: "run-done", label: "実行の進み：結果（承認待ち）", ticket: "K-1522" },
  { id: "run-records", label: "実行の進み：記録（横の面・全画面の形）", ticket: "K-1522" },
  { id: "run-empty", label: "実行の進み：空（実施事項が無い）", ticket: "K-1522" },
  { id: "run-off-plan", label: "実行の進み：押せない（プラン）", ticket: "K-1522" },
  { id: "run-off-role", label: "実行の進み：押せない（役割・閲覧のみ）", ticket: "K-1522" },
  { id: "run-off-busy", label: "実行の進み：押せない（PC の AI が動いている）", ticket: "K-1522" },
  { id: "run-off-stop", label: "実行の進み：押せない（止めるは頼んだ人と管理者だけ）", ticket: "K-1522" },
  { id: "run-error-read", label: "実行の進み：エラー（読み込めない）", ticket: "K-1522" },
  { id: "run-error-send", label: "実行の進み：エラー（会話に送れなかった）", ticket: "K-1522" },
  { id: "run-error-stop", label: "実行の進み：エラー（止めた印を付けられなかった）", ticket: "K-1522" },
  { id: "run-auth", label: "実行の進み：ログインが切れた", ticket: "K-1522" },
];
// 起動設定は関門 WEB_ENV から読む（process.env を読むのは lib/env.ts だけ・G13）
if (!WEB_ENV.isProduction) {
  const a = MOCKS.map((m) => `${m.id}:${m.ticket}`).join("|");
  const b = MOCK_ROWS.map((m) => `${m.id}:${m.ticket}`).join("|");
  if (a !== b) throw new Error("v105-claude-cards の MOCKS と cards/*.mocks.ts の行が食い違う");
}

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
