"use client";
// 段 8（F7 毎日見る・探す・片付ける）の下絵のモックの集め場所（部品先行・枝 c/段8）。
//   状態の見出し（id・画面・名前・持ち主の葉・幅）をここに書き並べ（canvas_field_gate が読む）、描く中身は states/<区画>.tsx にある。
//   id を足す・消すときは、ここと states の両方を直す（renderOf は無い id で止まる）
import type { Theme } from "@/lib/theme";
import type { MockEntry } from "./types";
import { NOTICE_RENDERS } from "./states/notice";
import { OVERVIEW_MOCKS } from "./states/overview";
import { SAVED_MOCKS } from "./states/saved";
import { STOPPED_MOCKS } from "./states/stopped";

export type { MockEntry } from "./types";

const BODIES: Record<string, MockEntry["render"]> = {
  ...NOTICE_RENDERS,
  ...Object.fromEntries([...OVERVIEW_MOCKS, ...SAVED_MOCKS, ...STOPPED_MOCKS].map((m) => [m.id, m.render])),
};

function renderOf(id: string): MockEntry["render"] {
  return (theme) => {
    const body = BODIES[id];
    if (!body) throw new Error(`下絵の中身が無い状態：${id}`);
    return body(theme);
  };
}

export const MOCKS: readonly MockEntry[] = [
  { id: "f7-bell-open", screen: "shell", label: "知らせの一覧（ベルを押して横に重なって開く・未読 3・種類の札・すべて既読にする・過去の知らせ）", ticket: "K-467", leaf: "K-467", widths: [1440], render: renderOf("f7-bell-open") },
  { id: "f7-bell-past", screen: "shell", label: "過去の知らせを開いた形（読んだもの・30 日分まで）", ticket: "K-467", leaf: "K-467", widths: [1440], render: renderOf("f7-bell-past") },
  { id: "f7-bell-filter", screen: "shell", label: "未読だけ・人で絞る ▾ を開いた", ticket: "K-467", leaf: "K-467", widths: [1440], render: renderOf("f7-bell-filter") },
  { id: "f7-bell-empty", screen: "shell", label: "知らせが 1 件も無い", ticket: "K-467", leaf: "K-467", widths: [375, 1440], render: renderOf("f7-bell-empty") },
  { id: "f7-bell-failed", screen: "shell", label: "知らせを読み込めない（もう一度）", ticket: "K-467", leaf: "K-467", widths: [1440], render: renderOf("f7-bell-failed") },
  { id: "f7-bell-mobile", screen: "shell", label: "スマホ｜知らせ（全画面・すべて既読・未読 3・@ 1）", ticket: "K-467", leaf: "K-467", widths: [375], render: renderOf("f7-bell-mobile") },
  { id: "f7-shell-badges", screen: "shell", label: "外枠の数：承認待ち・グループごとの数・ベルの数（0 のとき数を出さない・99+）", ticket: "K-466", leaf: "K-466", widths: [375, 1440], render: renderOf("f7-shell-badges") },
  { id: "f7-search-start", screen: "shell", label: "探す欄を開いた・まだ打っていない（⌘K の案内）", ticket: "K-471", leaf: "K-471", widths: [1440], render: renderOf("f7-search-start") },
  { id: "f7-search-results", screen: "shell", label: "結果（チケット・ナレッジ・決定・会話・↑↓ Enter・札を押すとその種類だけ）", ticket: "K-471", leaf: "K-471", widths: [375, 1440], render: renderOf("f7-search-results") },
  { id: "f7-search-empty", screen: "shell", label: "合うものが無い", ticket: "K-471", leaf: "K-471", widths: [375, 1440], render: renderOf("f7-search-empty") },
  { id: "f7-search-wait", screen: "shell", label: "探している間／探せなかった（もう一度）", ticket: "K-471", leaf: "K-471", widths: [1440], render: renderOf("f7-search-wait") },
  { id: "f7-search-mobile", screen: "shell", label: "スマホ：虫眼鏡で帯いっぱいに開いた探す欄と結果", ticket: "K-471", leaf: "K-471", widths: [375], render: renderOf("f7-search-mobile") },
  { id: "f7-mine", screen: "tickets", label: "自分に関わるもの（札 4・絞りの札 5・期限で区切った表・右の列）", ticket: "K-478", leaf: "K-478", widths: [1440], render: renderOf("f7-mine") },
  { id: "f7-mine-mobile", screen: "tickets", label: "スマホ｜一覧（1 件 1 行・ガントのタブは出さない）", ticket: "K-478", leaf: "K-478", widths: [375], render: renderOf("f7-mine-mobile") },
  { id: "f7-overview", screen: "tickets", label: "概要（最近の更新・状態の内訳・節目 0 件・残りの量と分類ごとは空の枠）", ticket: "K-480", leaf: "K-480", widths: [375, 1440], render: renderOf("f7-overview") },
  { id: "f7-calendar", screen: "tickets", label: "カレンダー（月・日付の置き方・ほか N 件・期限が決まっていない 4 件）", ticket: "K-481", leaf: "K-481", widths: [375, 1440], render: renderOf("f7-calendar") },
  { id: "f7-calendar-day", screen: "tickets", label: "日を開く（11/5 の小窓・日を動かすには理由が要る・この日が期限で作る）", ticket: "K-481", leaf: "K-481", widths: [375, 1440], render: renderOf("f7-calendar-day") },
  { id: "f7-view-empty", screen: "tickets", label: "カレンダー・ガントに出すチケットが無い", ticket: "K-481", leaf: "K-481", widths: [375, 1440], render: renderOf("f7-view-empty") },
  { id: "f7-gantt", screen: "tickets", label: "ガント（日／週／月・まとめ方 親子・節目の旗・今日・スマホは出さない）", ticket: "K-482", leaf: "K-482", widths: [1440], render: renderOf("f7-gantt") },
  { id: "f7-gantt-move", screen: "tickets", label: "期限を動かす確かめ（親の期限・あとに続くものは押せない・土日を飛ばす・理由が要る）", ticket: "K-482", leaf: "K-482", widths: [1440], render: renderOf("f7-gantt-move") },
  { id: "f7-gantt-nodate", screen: "tickets", label: "開始・期限が無い 4 件（つかんで日へ落とす・日を入れる）", ticket: "K-482", leaf: "K-482", widths: [1440], render: renderOf("f7-gantt-nodate") },
  { id: "f7-hold-view", screen: "tickets", label: "保留中の出し方（ガントの保留色・指すと理由と再開の条件・詰まりの印は押せない形）", ticket: "K-482", leaf: "K-482", widths: [1440], render: renderOf("f7-hold-view") },
  { id: "f7-save-dialog", screen: "tickets", label: "検索条件を保存（名前・条件の要約・見える人・左のメニューに出す・知らせる）", ticket: "K-479", leaf: "K-479", widths: [375, 1440], render: renderOf("f7-save-dialog") },
  { id: "f7-save-error", screen: "tickets", label: "保存できない（同じ名前・口が断った。名前が空・上限も同じ形）", ticket: "K-479", leaf: "K-479", widths: [375, 1440], render: renderOf("f7-save-error") },
  { id: "f7-saved-menu", screen: "shell", label: "保存した見え方が左のメニューのグループの下に並ぶ（開く・名前を直す・消す）", ticket: "K-479", leaf: "K-479", widths: [375, 1440], render: renderOf("f7-saved-menu") },
  { id: "f7-filter-advanced", screen: "tickets", label: "条件を組む（担当者が…かつ 期限が…・まとまり どれか 1 つ・ことばで探すは押せない形）", ticket: "K-478", leaf: "K-478", widths: [375, 1440], render: renderOf("f7-filter-advanced") },
  { id: "f7-view-settings", screen: "tickets", label: "表示設定（列・1 行の高さ・まとめる・並べ方・グループの既定にする＝マネージャーだけ）", ticket: "K-478", leaf: "K-478", widths: [375, 1440], render: renderOf("f7-view-settings") },
  { id: "f7-mine-settings", screen: "tickets", label: "自分に関わるものの見え方（上の数字・右に出すもの・表の分け方・入れるもの）", ticket: "K-478", leaf: "K-478", widths: [375, 1440], render: renderOf("f7-mine-settings") },
  { id: "f7-tidy-marks", screen: "tickets", label: "印の並び：期限切れの炎・期限間近（案）・詰まり（案）を 一覧・詳細の頭・数の札・カレンダーとガントで", ticket: "K-478", leaf: "K-478", widths: [375, 1440], render: renderOf("f7-tidy-marks") },
  { id: "f7-tidy-numbers", screen: "tickets", label: "数の札を押して絞った（期限切れ。もう一度押すと戻る）", ticket: "K-478", leaf: "K-478", widths: [375, 1440], render: renderOf("f7-tidy-numbers") },
  { id: "f7-tidy-due", screen: "tickets", label: "期限を変える（今日・明日・今週の金曜・来週の月曜・月のカレンダー・時刻・理由・期限をなくす）", ticket: "K-484", leaf: "K-484", widths: [375, 1440], render: renderOf("f7-tidy-due") },
  { id: "f7-tidy-due-error", screen: "tickets", label: "期限を変える：理由が空・過去日・同時に変えられた", ticket: "K-484", leaf: "K-484", widths: [375, 1440], render: renderOf("f7-tidy-due-error") },
  { id: "f7-tidy-stuck-up", screen: "tickets", label: "「詰まっています」と手で上げる（押せない形）", ticket: "K-478", leaf: "K-478", widths: [375, 1440], render: renderOf("f7-tidy-stuck-up") },
  { id: "f7-stop-pc-closed", screen: "tickets", label: "理由：PC が閉じている（承認済みで実行待ち・承認から 3 時間）", ticket: "K-486", leaf: "K-486", widths: [375, 1440], render: renderOf("f7-stop-pc-closed") },
  { id: "f7-stop-ask-again", screen: "tickets", label: "承認から 24 時間を過ぎた：実行の前にもう一度聞く", ticket: "K-486", leaf: "K-486", widths: [1440], render: renderOf("f7-stop-ask-again") },
  { id: "f7-stop-broken", screen: "tickets", label: "理由：PC か AI が壊れた（Bridge が古い・本体が落ちてきていない・ログインしていない・ブラウザとつながらない）", ticket: "K-486", leaf: "K-486", widths: [375, 1440], render: renderOf("f7-stop-broken") },
  { id: "f7-stop-retry", screen: "tickets", label: "一手：もう一度（「AI に任せる」を押した後・PC が受け取るのを待つ）", ticket: "K-486", leaf: "K-486", widths: [1440], render: renderOf("f7-stop-retry") },
  { id: "f7-stop-takeover", screen: "tickets", label: "一手：自分で直す（AI の仕事を外し、担当者が自分で進める）", ticket: "K-486", leaf: "K-486", widths: [1440], render: renderOf("f7-stop-takeover") },
  { id: "f7-stop-denied", screen: "tickets", label: "担当者でない人は見るだけ（一手は押せない形・訳は指を置くと読める）", ticket: "K-486", leaf: "K-486", widths: [375, 1440], render: renderOf("f7-stop-denied") },
  { id: "f7-delete-menu", screen: "tickets", label: "「…」を開いた：消す（ほかの項目は段 5 の物・押せない形）", ticket: "K-590", leaf: "K-590", widths: [375, 1440], render: renderOf("f7-delete-menu") },
  { id: "f7-delete-confirm", screen: "tickets", label: "消す前の確認（一緒に起きること・30 日・理由・やめる／消す）", ticket: "K-590", leaf: "K-590", widths: [375, 1440], render: renderOf("f7-delete-confirm") },
  { id: "f7-delete-children", screen: "tickets", label: "子・孫がいる親を消す：別の親へ移す／一緒に消す／親を外して単体にする", ticket: "K-590", leaf: "K-590", widths: [375, 1440], render: renderOf("f7-delete-children") },
  { id: "f7-delete-denied", screen: "tickets", label: "消せない（権限が無い）：口が断った赤い箱・書いた理由は残る", ticket: "K-590", leaf: "K-590", widths: [1440], render: renderOf("f7-delete-denied") },
  { id: "f7-delete-undo", screen: "tickets", label: "消した直後：小さな知らせ「元に戻す」と、消えた後の一覧", ticket: "K-590", leaf: "K-590", widths: [375, 1440], render: renderOf("f7-delete-undo") },
  { id: "f7-delete-archive", screen: "tickets", label: "アーカイブ（押せない形で 1 つだけ置く案・準備中）", ticket: "K-590", leaf: "K-590", widths: [1440], render: renderOf("f7-delete-archive") },
];

export function MockView({ id, theme }: { id: string; theme: Theme }) {
  const m = MOCKS.find((x) => x.id === id);
  if (!m) return <main className="k-root k-page"><p>この状態はありません：{id}</p></main>;
  return <>{m.render(theme)}</>;
}
