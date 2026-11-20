"use client";
// 段 5（F4 チケットを作って中身を決める）の下絵のモック（部品先行・枝 c/段5）。本番と同じ部品（features/F4/<区画>/views.tsx・
//   features/F4/create-ticket の今の部品・components/k）を、決めた値で並べる。1 つの id ＝ 1 つの状態。
//   代表に聞くこと（07_functional/段5-F4/代表に聞くこと.md）のおすすめのとおりに作る（答えが違えば直す）：
//   1 AI と話して作る・AI の案・AI の点検は押せない形／2 区画の入力は文章・箇条書き・チェックリスト・表・日付／3 本文は区画ごとの入力欄で直す／
//   4 期限を変えるときは理由を取る・日付だけ／5 分類は押せない形／6 複製はキャンバスどおり（実施事項のチェックは外して写す）／7 作るときは誰でも担当者にできる
//   状態の並びは機械が読む（scripts/ci/canvas_field_gate.py と画面の試験）：{ id, screen, label, ticket, leaf } の順と引用符を崩さない。
//   描き分けは render-create.tsx（作る面と小窓）と render-detail.tsx（詳細）。共通の枠と見本の値は frame.tsx
import type { Theme } from "@/lib/theme";
import { renderCreate } from "./render-create";
import { renderDetail } from "./render-detail";

export interface MockEntry {
  id: string;
  screen: "tickets";
  label: string;
  /** この状態を本物にする画面の葉（11_tickets/K-431〜K-453） */
  ticket: string;
  /** 下絵の頁に出す葉の名前（ticket と同じ番号・07_functional/段5-F4/切り方.md） */
  leaf: string;
}

export const MOCKS: readonly MockEntry[] = [
  // 作る面と小窓
  { id: "f4-create-text", screen: "tickets", label: "作る面：区画を文章で書く", ticket: "K-442", leaf: "K-442" },
  { id: "f4-create-checklist", screen: "tickets", label: "作る面：実施事項をチェックリストで書く", ticket: "K-442", leaf: "K-442" },
  { id: "f4-create-table", screen: "tickets", label: "作る面：請求の内訳を表で書く", ticket: "K-442", leaf: "K-442" },
  { id: "f4-create-missing", screen: "tickets", label: "作る面：必須が足りない（作るの前の確かめ）", ticket: "K-442", leaf: "K-442" },
  { id: "f4-create-error", screen: "tickets", label: "作る面：作れなかった（書いたものは残る）", ticket: "K-442", leaf: "K-442" },
  { id: "f4-parent-dialog", screen: "tickets", label: "親を決める小窓", ticket: "K-443", leaf: "K-443" },
  { id: "f4-parent-none", screen: "tickets", label: "親を決める小窓：合うチケットが無い", ticket: "K-443", leaf: "K-443" },
  { id: "f4-parent-limit", screen: "tickets", label: "親を決める小窓：3 段目は選べない", ticket: "K-443", leaf: "K-443" },
  { id: "f4-due-dialog", screen: "tickets", label: "期限を決める小窓（作る面）", ticket: "K-444", leaf: "K-444" },
  { id: "f4-due-reason", screen: "tickets", label: "期限を変える小窓（詳細・理由）", ticket: "K-444", leaf: "K-444" },
  { id: "f4-due-past", screen: "tickets", label: "期限を決める小窓：過去は選べない", ticket: "K-444", leaf: "K-444" },
  { id: "f4-wt-auto", screen: "tickets", label: "業務の型：候補が 1 つで自動", ticket: "K-445", leaf: "K-445" },
  { id: "f4-wt-pick", screen: "tickets", label: "業務の型を選ぶ小窓（候補が複数）", ticket: "K-445", leaf: "K-445" },
  { id: "f4-wt-none", screen: "tickets", label: "業務の型：候補が無い（このまま作れる）", ticket: "K-445", leaf: "K-445" },
  { id: "f4-dup-pick", screen: "tickets", label: "過去のチケットから複製：元を選ぶ", ticket: "K-446", leaf: "K-446" },
  { id: "f4-dup-dialog", screen: "tickets", label: "詳細の複製の小窓（写す物）", ticket: "K-446", leaf: "K-446" },
  { id: "f4-dup-error", screen: "tickets", label: "複製できなかった", ticket: "K-446", leaf: "K-446" },
  { id: "f4-home-empty", screen: "tickets", label: "空の一覧のおすすめ 3 つ", ticket: "K-453", leaf: "K-453" },
  // 詳細
  { id: "f4-more-menu", screen: "tickets", label: "詳細の「…」（使える物と押せない物）", ticket: "K-458", leaf: "K-458" },
  { id: "f4-edit-section", screen: "tickets", label: "本文を書いている", ticket: "K-447", leaf: "K-447" },
  { id: "f4-edit-conflict", screen: "tickets", label: "本文を書いている：先に直されていた", ticket: "K-447", leaf: "K-447" },
  { id: "f4-edit-session-lost", screen: "tickets", label: "本文を書いている：ログインが切れた", ticket: "K-447", leaf: "K-447" },
  { id: "f4-add-section", screen: "tickets", label: "見出しを足す", ticket: "K-448", leaf: "K-448" },
  { id: "f4-add-section-name", screen: "tickets", label: "見出しを足す：自由欄の名前を付ける", ticket: "K-448", leaf: "K-448" },
  { id: "f4-remove-section", screen: "tickets", label: "見出しを消す確かめ", ticket: "K-448", leaf: "K-448" },
  { id: "f4-versions", screen: "tickets", label: "版と差分", ticket: "K-449", leaf: "K-449" },
  { id: "f4-versions-more", screen: "tickets", label: "版と差分：版の一覧が長い（前の版をもっと見る）", ticket: "K-449", leaf: "K-449" },
  { id: "f4-versions-restore", screen: "tickets", label: "版を戻す確かめ", ticket: "K-449", leaf: "K-449" },
  { id: "f4-specs-collapsed", screen: "tickets", label: "テスト仕様：閉じた形（件数と「開く」）", ticket: "K-450", leaf: "K-450" },
  { id: "f4-specs", screen: "tickets", label: "テスト仕様の表", ticket: "K-450", leaf: "K-450" },
  { id: "f4-specs-empty", screen: "tickets", label: "テスト仕様：項目が無い", ticket: "K-450", leaf: "K-450" },
  { id: "f4-spec-off", screen: "tickets", label: "テスト仕様：OFF にする理由", ticket: "K-450", leaf: "K-450" },
  { id: "f4-spec-edit", screen: "tickets", label: "テスト仕様：項目を直す", ticket: "K-450", leaf: "K-450" },
  { id: "f4-spec-add", screen: "tickets", label: "テスト仕様：項目を足す小窓", ticket: "K-450", leaf: "K-450" },
  { id: "f4-spec-delete", screen: "tickets", label: "テスト仕様：項目を消す確かめ", ticket: "K-450", leaf: "K-450" },
  { id: "f4-specs-readonly", screen: "tickets", label: "テスト仕様：書けない人（閲覧のみ）", ticket: "K-450", leaf: "K-450" },
  { id: "f4-spec-lint", screen: "tickets", label: "抜けを点検する小窓", ticket: "K-451", leaf: "K-451" },
  { id: "f4-links-collapsed", screen: "tickets", label: "子・つながり：閉じた形（件数と「開く」）", ticket: "K-452", leaf: "K-452" },
  { id: "f4-links", screen: "tickets", label: "子・つながり", ticket: "K-452", leaf: "K-452" },
  { id: "f4-links-empty", screen: "tickets", label: "子・つながり：どちらも無い", ticket: "K-452", leaf: "K-452" },
  { id: "f4-link-remove", screen: "tickets", label: "つながりを外す確かめ", ticket: "K-452", leaf: "K-452" },
  { id: "f4-links-variants", screen: "tickets", label: "子・つながり：派生先と見えない相手", ticket: "K-452", leaf: "K-452" },
  { id: "f4-link-add", screen: "tickets", label: "つながりを足す小窓", ticket: "K-452", leaf: "K-452" },
];

export function MockView({ id, theme }: { id: string; theme: Theme }) {
  const node = renderCreate(id, theme) ?? renderDetail(id, theme);
  if (node === null) return <p>この状態はまだありません：{id}</p>;
  return node;
}
