// K-1630「箱・窓の中に置く読み込み中の表示を、部品の置き方 1 つにそろえる」の形の試験（ブラウザなし）。
//   行 ID（K1630-LIB-…）は 11_tickets/K-1630.md の表と 1 対 1。置かれた位置そのものは実際の画面で測る（apps/web/tests/k/k1630-loading-boxes.spec.ts）。
//   PLACES は読み込み中の表示（<Loading・<LoadingBody・<PageLoading）を出す所の全部の表。所を足したら・減らしたら、ここに置く側の形と一緒に書く
//   （載っていない所・数が違う所は K1630-LIB-004 が赤にする）。
//   OWN は部品を通さない自前の待ち（字だけ・空の aria-busy）で、訳があって残している所の全部の表（足したら K1630-LIB-007 が赤にする）。
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LoadingBody } from "@/components/k/skeleton";
import { Loading } from "@/components/k/states";

const WEB = join(dirname(fileURLToPath(import.meta.url)), "..");
const count = (html: string, re: RegExp) => (html.match(re) ?? []).length;
/** 読み込み中の表示を出す書き方（部品 3 つ。ファイルの中で同じ名前を自前で作った物も数える） */
const SITE = /<(?:LoadingBody|PageLoading|Loading)[ />]/g;

/** 置く側の形。page：頁の枠の中・余白のある箱の中（部品は余白も枠も足さない）／panel：余白の無い面（帯のすぐ下）／
 *  box：枠線のある余白の無い箱／detail：チケットの詳細が入る窓の中（詳細の列と同じ幅・同じ左右の余白）／
 *  flow：左右の余白を置く側が持つ流れの箱の中（帯のすぐ下・部品は上下の余白だけを持つ） */
type Holder = "page" | "panel" | "box" | "detail" | "flow";
const HOLDERS = ["panel", "box", "detail", "flow"] as const;
interface Place {
  /** この書き方の数（ファイルの中） */
  n: number;
  /** panel・box・detail・flow の数（残りは page） */
  panel?: number;
  box?: number;
  detail?: number;
  flow?: number;
  /** 置く側（どこの中か） */
  at: string;
}
const holderOf = (p: Place): Holder =>
  p.flow ? "flow" : p.detail ? "detail" : p.box ? "box" : p.panel ? "panel" : "page";

/** 読み込み中の表示を出す所の全部（apps/web からの道・下絵と見本の app/(dev) と部品そのものは除く）。67 ファイル・85 か所 */
const PLACES: Readonly<Record<string, Place>> = {
  "app/(work)/audit/page.tsx": { n: 1, at: "頁の入口の fallback（頁の枠ごと出す部品）" },
  "app/(work)/workspace/ai/page.tsx": { n: 1, at: "頁の入口の fallback（頁の枠ごと出す部品）" },
  "components/wizard/require-setup.tsx": { n: 2, at: "頁の枠ごと（PageLoading）" },
  "features/F1/security/security-screen.tsx": { n: 2, at: "頁の枠 section.k-page の中" },
  "features/F10/account/notify-screen.tsx": { n: 2, at: "頁の枠の中（見出しの下）" },
  "features/F10/account/profile.tsx": { n: 1, at: "頁の枠 .k-page.k-me-page の中" },
  "features/F10/account/sessions-area.tsx": { n: 1, at: "余白のある区画のカードの中（形 lines）" },
  "features/F10/ai/me-ai-screen.tsx": { n: 1, at: "頁の枠の中" },
  "features/F10/ai/ws-ai-screen.tsx": { n: 1, at: "頁の枠の中" },
  "features/F10/invite/members-page.tsx": { n: 2, at: "頁の枠の中（タブの下・.k-inv-body）" },
  "features/F10/member/views.tsx": { n: 1, at: "頁の枠の中（.k-f10d-body）" },
  "features/F10/ws/audit-screen.tsx": { n: 1, at: "頁の枠の中（記録の並びの所）" },
  "features/F10/ws/settings.tsx": { n: 1, at: "頁の枠の中" },
  "features/F11/requests/requests-page.tsx": { n: 3, at: "頁の枠ごと 2・頁の枠の中の区画 1（形 lines）" },
  "features/F12/billing/views.tsx": { n: 1, at: "頁の枠 PageBody の中" },
  "features/F12/help/help-screen.tsx": { n: 1, at: "頁の枠ごと（PageLoading）" },
  "features/F12/help/notice-screen.tsx": { n: 1, at: "頁の枠ごと（PageLoading）" },
  "features/F12/help/thread-screen.tsx": { n: 1, at: "頁の枠ごと（PageLoading）" },
  "features/F12/ops-plan-mcp/plan-mcp-views.tsx": { n: 1, at: "頁の枠の中（.k-op-body）" },
  "features/F12/ops/ops-frame.tsx": { n: 2, at: "頁の枠ごと（PageLoading）" },
  "features/F12/ops/team-screen.tsx": { n: 1, at: "頁の枠ごと（PageLoading）" },
  "features/F12/ops/ws-list-screen.tsx": { n: 1, at: "頁の枠 PageBody の中" },
  "features/F12/ops/ws-tenant-screen.tsx": { n: 2, at: "頁の枠ごと 1・余白のある区画の中 1（形 lines）" },
  "features/F12/ops2/bills-screen.tsx": { n: 1, at: "頁の枠ごと（PageLoading）" },
  "features/F12/ops2/inbox-screen.tsx": { n: 1, at: "頁の枠ごと（PageLoading）" },
  "features/F12/ops2/invoice-template-screen.tsx": { n: 1, at: "頁の枠ごと（PageLoading）" },
  "features/F12/ops2/notice-screen.tsx": { n: 1, at: "頁の枠ごと（PageLoading）" },
  "features/F12/ops2/notice-write-screen.tsx": { n: 1, at: "頁の枠ごと（PageLoading）" },
  "features/F12/ops2/notices-screen.tsx": { n: 1, at: "頁の枠ごと（PageLoading）" },
  "features/F12/ops2/operations-screen.tsx": { n: 1, at: "頁の枠ごと（PageLoading）" },
  "features/F12/ops2/plan-history-screen.tsx": { n: 1, at: "頁の枠ごと（PageLoading）" },
  "features/F12/ops2/plan-proposal-screen.tsx": { n: 1, at: "頁の枠ごと（PageLoading）" },
  "features/F12/ops2/plans-screen.tsx": { n: 1, at: "頁の枠ごと（PageLoading）" },
  "features/F12/ops2/template-edit-screen.tsx": { n: 1, at: "頁の枠ごと（PageLoading）" },
  "features/F12/ops2/template-update-screen.tsx": { n: 1, at: "頁の枠ごと（PageLoading）" },
  "features/F12/ops2/templates-screen.tsx": { n: 1, at: "頁の枠ごと（PageLoading）" },
  "features/F11/share/views.tsx": { n: 1, at: "小窓 Dialog の本文（余白のある .k-dialog-body・形 lines）" },
  "features/F3/connect-pc/connect-pc.tsx": { n: 2, at: "頁の枠 PcFrame の中" },
  "features/F3/credentials/credentials-screen.tsx": { n: 1, at: "頁の枠の中（タブの下）" },
  "features/F4/create-ticket/create-ticket.tsx": {
    n: 1,
    panel: 1,
    at: "作る面の器 .k-create-wrap（余白 0・帯のすぐ下。下書きを読む間は余白を持つ form が隠れている）",
  },
  "features/F4/create-ticket/drafts-button.tsx": {
    n: 1,
    at: "小窓 Dialog の本文（余白のある .k-dialog-body・形 lines）",
  },
  "features/F4/create-ticket/ticket-detail.tsx": {
    n: 1,
    detail: 1,
    at: "右の窓・中央の窓の中 .k-peek-body（詳細を読む間・左右の余白 0・読み終えた詳細の列と同じ左右）",
  },
  "features/F4/create-ticket/tickets-page.tsx": {
    n: 2,
    at: "作る頁の本文（余白のある .k-create-body）2 つ（ログインを確かめる間・選ぶ物を読む間）",
  },
  "features/F4/doc/editor/doc-editor.tsx": {
    n: 1,
    at: "自前の Loading（本文の欄と同じ箱 .k-f4d-ed2・共通の部品ではない）",
  },
  "features/F4/links/links-block.tsx": {
    n: 1,
    at: "子チケット・つながりのカードの本文（余白のある .k-f4-links-body・形 lines）",
  },
  "features/F4/ticket-list/list-page.tsx": { n: 4, at: "一覧の本文（余白のある .k-list-body の中）" },
  "features/F4/ticket-peek/peek-host.tsx": {
    n: 1,
    detail: 1,
    at: "右の窓・中央の窓の中 .k-peek-body（番号を引く間・左右の余白 0・読み終えた詳細の列と同じ左右）",
  },
  "features/F4/versions/versions-view.tsx": { n: 1, at: "版の頁の枠の中の右の列（形 lines）" },
  "features/F5/approve-complete/queue.tsx": { n: 1, at: "頁の枠の中（余白のある .k-ap-body）" },
  "features/F5/more/focus/focus-view.tsx": {
    n: 2,
    at: "集中の面の本文（余白のある .k-more-focus-main）・余白のあるカードの中（形 lines）",
  },
  "features/F5/room/done.tsx": {
    n: 1,
    box: 1,
    at: "枠線のある余白の無い箱 .k-room-card.k-room-flush（道具の帯の下・棒の箱の数 3 はそのまま・2026-12-24 の決め）",
  },
  "features/F5/room/overview.tsx": { n: 1, at: "部屋の頁の枠の中（RoomLoading）" },
  "features/F5/room/ticket-talk.tsx": { n: 1, at: "詳細の右のパネル（余白のある .k-room-panel の中・形 lines）" },
  "features/F6/thread/panel.tsx": {
    n: 1,
    flow: 1,
    at: "やり取りの流れの箱 .k-talk-thread の中（絞る帯のすぐ下・左右の余白 md は箱が持つ・上の余白 0。頁のパネルと窓の区画の両方・書く欄を下に留める）",
  },
  "features/F7/calendar/calendar-view.tsx": {
    n: 1,
    box: 1,
    at: "月の箱 .k-f7-calendar-card（枠線・余白 0・道具の帯の下）",
  },
  "features/F7/calendar/day-dialog.tsx": {
    n: 1,
    at: "小窓 Dialog の本文（余白のある .k-dialog-body・形 lines・日の一覧を読む間・K-1679）",
  },
  "features/F7/gantt/gantt-chart.tsx": {
    n: 1,
    box: 1,
    at: "ガントの箱の中 .k-f7-gantt-body（表の部品を遅く読む間・枠線のある箱の中・余白 0）",
  },
  "features/F7/gantt/gantt-view.tsx": { n: 1, box: 1, at: "ガントの箱 .k-f7-gantt-card（枠線・余白 0・道具の帯の下）" },
  "features/F7/overview/overview-view.tsx": { n: 2, at: "一覧の本文（余白のある .k-list-body の中）" },
  "features/F9/knowledge/admin-main.tsx": { n: 1, at: "余白のあるカード Card の中（形 lines）" },
  "features/F9/knowledge/dialogs.tsx": { n: 1, at: "小窓 Dialog の本文（余白のある .k-dialog-body・形 lines）" },
  "features/F9/knowledge/knowledge-page.tsx": { n: 3, at: "余白のあるカード Card の中（形 lines）" },
  "features/F9/knowledge/review-admin.tsx": { n: 2, at: "余白のあるカード Card の中（形 lines）" },
  "features/F9/settings/fields-container.tsx": { n: 1, at: "頁の枠の中（形 lines）" },
  "features/F9/settings/settings-page.tsx": { n: 1, at: "頁の枠ごと（PageLoading）" },
  "features/F9/settings/views.tsx": { n: 1, at: "頁の枠の中（形 lines）" },
  "lib/auth/role.tsx": { n: 1, at: "頁の枠ごと（PageLoading）" },
};

/** 部品を通さない自前の待ちで、訳があって残している所の全部（busy：書いてある aria-busy の数・text：字だけの「読み込んでいます」「読み込み中」の数）。
 *  ここに無い所に自前の待ちを書いたら赤（共通の部品 Loading・LoadingBody を置く所だけ言って使う） */
const OWN: Readonly<Record<string, { busy?: number; text?: number; why: string }>> = {
  "components/ai/work.tsx": { busy: 1, why: "読み込みではない（AI が作業している間の印）" },
  "components/views/timeline.tsx": { text: 1, why: "前の画面の部品（新しい画面の部品 components/k を使わない所）" },
  "features/F11/portal/work-page.tsx": {
    text: 1,
    why: "ゲストの場所（外枠の無い頁・K-1401 の決めで棒にしない所）。字だけの形を積み石に替えるかは決める人に聞く",
  },
  "features/F12/ops/views-list.tsx": { busy: 1, why: "前の答えを薄く出したまま待つ形（data-stale・K-1398 の決め）" },
  "features/F4/doc/editor/doc-editor.tsx": {
    busy: 1,
    why: "本文の欄の箱だけを先に出す（画面が跳ねない・K-567・K-1451 の決め）",
  },
  "features/F4/doc/notion/notion-skeleton.tsx": { busy: 1, text: 1, why: "詳細の専用の棒（K-1482 の決め）" },
  "features/F4/ticket-list/filter-bar.tsx": {
    busy: 1,
    why: "1 行の札の並びの中の空の札（後から状態の札が現れて帯が動かないよう、札と同じ大きさで場所を取る・K-1623。共通の部品は行の並びで、札の並びに入らない）",
  },
  "features/F4/parent/parent-field.tsx": {
    busy: 1,
    why: "1 行の欄の中の空の印（共通の部品は行の並びで、1 行の欄に入らない。形を足すかは決める人に聞く）",
  },
  "features/F5/delegate/run-log.tsx": {
    text: 2,
    why: "実行の記録の 1 行。読めなかったときも同じ値（null）なので、棒（aria-busy）に替えると読めない画面で待ちが終わらない。読めないを分けてから替える（決める人に聞く）",
  },
};

/** 部品そのもの（数えない） */
const PARTS = new Set(["components/k/skeleton.tsx", "components/k/states.tsx"]);

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (n === "node_modules" || n === ".next" || n === "tests" || n === "test" || n === "(dev)") return [];
    return statSync(p).isDirectory() ? sources(p) : /\.tsx$/.test(n) ? [p] : [];
  });
}
const relOf = (file: string) => relative(WEB, file).split("\\").join("/");
const allSources = () => ["app", "components", "features", "lib"].flatMap((dir) => sources(join(WEB, dir)));

/** 読み込み中の表示を出すファイルと、その数（apps/web からの道） */
function found(): Record<string, number> {
  const out: Record<string, number> = {};
  for (const file of allSources()) {
    const rel = relOf(file);
    if (PARTS.has(rel)) continue;
    const n = count(readFileSync(file, "utf8"), SITE);
    if (n > 0) out[rel] = n;
  }
  return out;
}

/** 注釈を除いた中身（注釈の中の書き方を数えない） */
const code = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
/** 書いてある aria-busy（値が true か値なし。式で付け外しする物は数えない） */
const BUSY = /aria-busy(?:="true"|=\{true\}|(?=[\s/>]))/g;
/** 字だけの待ち（要素の中身が「読み込んでいます」「読み込み中」だけ） */
const TEXT = />\s*(?:読み込んでいます|読み込み中)[…。.]*\s*</g;

/** 部品を通さない自前の待ちを書いているファイルと、その数（新しい画面の部品 components/k の中は除く） */
function own(): Record<string, { busy?: number; text?: number }> {
  const out: Record<string, { busy?: number; text?: number }> = {};
  for (const file of allSources()) {
    const rel = relOf(file);
    if (rel.startsWith("components/k/")) continue;
    const src = code(readFileSync(file, "utf8"));
    const busy = count(src, BUSY);
    const text = count(src, TEXT);
    if (busy + text > 0) out[rel] = { ...(busy ? { busy } : {}), ...(text ? { text } : {}) };
  }
  return out;
}

/** CSS の決まり（@media の中も開いて、選ぶ字 → 中身。同じ選ぶ字は並べる） */
function rulesOf(css: string): { sel: string; body: string; media: string }[] {
  const out: { sel: string; body: string; media: string }[] = [];
  const walk = (text: string, media: string) => {
    for (const m of text.matchAll(/([^{}]+)\{((?:[^{}]|\{[^{}]*\})*)\}/g)) {
      const sel = (m[1] ?? "").trim().split(/\s+/).join(" ");
      if (sel.startsWith("@media")) walk(m[2] ?? "", sel);
      else if (!sel.startsWith("@")) out.push({ sel, body: m[2] ?? "", media });
    }
  };
  walk(css.replace(/\/\*[\s\S]*?\*\//g, ""), "");
  return out;
}
/** 決まりの中の 1 つの値（空白は 1 つにそろえる） */
const valueOf = (body: string, prop: string): string =>
  (new RegExp(`(?:^|;)\\s*${prop}:\\s*([^;]+);`).exec(body)?.[1] ?? "").trim().split(/\s+/).join(" ");

describe("K-1630 箱・窓の中に置く読み込み中の表示", () => {
  it("K1630-LIB-001 LoadingBody：place 無し・page は印なし。panel・box・detail・flow は data-inset と data-place（その名前）。inset だけでも data-inset（K-1576 のまま）。box でも棒の箱と行の数は同じ（table は箱 1・行 7、list は箱 3）", () => {
    const plain = renderToString(createElement(LoadingBody));
    const page = renderToString(createElement(LoadingBody, { place: "page" }));
    const panel = renderToString(createElement(LoadingBody, { place: "panel", shape: "lines" }));
    const box = renderToString(createElement(LoadingBody, { place: "box", shape: "table" }));
    const detail = renderToString(createElement(LoadingBody, { place: "detail", shape: "lines" }));
    const flow = renderToString(createElement(LoadingBody, { place: "flow", shape: "lines" }));
    const inset = renderToString(createElement(LoadingBody, { inset: true }));
    for (const html of [plain, page]) {
      expect(html).not.toContain("data-inset");
      expect(html).not.toContain("data-place");
    }
    for (const [html, name] of [
      [panel, "panel"],
      [box, "box"],
      [detail, "detail"],
      [flow, "flow"],
    ] as const) {
      expect(html).toContain('data-inset=""');
      expect(html).toContain(`data-place="${name}"`);
    }
    expect(inset).toContain('data-inset=""');
    expect(inset).not.toContain("data-place");
    for (const html of [plain, page, panel, box, detail, flow, inset])
      expect(count(html, /class="k-page-loading-body"/g)).toBe(1);
    // 置き方で中の形（棒の箱と行の数）は変えない（K1406-UI-007・008・009・013・014 が数える）
    expect(count(box, /class="k-skel-box"/g)).toBe(count(plain, /class="k-skel-box"/g));
    expect(count(box, /class="k-skel-box"/g)).toBe(1);
    expect(count(box, /class="k-skel-row"/g)).toBe(7);
    const listBox = renderToString(createElement(LoadingBody, { place: "box", shape: "list" }));
    expect(count(listBox, /class="k-skel-box"/g)).toBe(3);
    expect(count(detail, /class="k-skel-box"/g)).toBe(0);
    expect(count(detail, /class="k-skel-bar"/g)).toBe(5);
    expect(count(flow, /class="k-skel-box"/g)).toBe(0);
    expect(count(flow, /class="k-skel-bar"/g)).toBe(5);
  });

  it("K1630-LIB-002 Loading（共通の別名）：place を LoadingBody へそのまま渡す。渡さなければ印なし", () => {
    const plain = renderToString(createElement(Loading));
    const panel = renderToString(createElement(Loading, { place: "panel" }));
    const box = renderToString(createElement(Loading, { place: "box", shape: "table" }));
    const detail = renderToString(createElement(Loading, { place: "detail" }));
    expect(plain).not.toContain("data-inset");
    expect(plain).not.toContain("data-place");
    expect(panel).toContain('data-inset=""');
    expect(panel).toContain('data-place="panel"');
    expect(box).toContain('data-place="box"');
    expect(count(box, /class="k-skel-box"/g)).toBe(1);
    expect(detail).toContain('data-inset=""');
    expect(detail).toContain('data-place="detail"');
    const flow = renderToString(createElement(Loading, { place: "flow" }));
    expect(flow).toContain('data-inset=""');
    expect(flow).toContain('data-place="flow"');
  });

  it('K1630-LIB-003 CSS：data-place="box" の中の棒の箱は枠線・余白・地を描かない。上下の余白の決まりは data-inset の 1 つだけ。place ごとの決まりは box の 1 つ・flow の 1 つ（左右の余白 0 だけ）と detail の 2 つ（広い幅・767 以下）だけで、detail は左右と幅だけを持つ（上下の余白・色を足していない）', () => {
    const css = readFileSync(join(WEB, "components/k/skeleton.css"), "utf8");
    const bare = /\.k-page-loading-body\[data-place="box"\] \.k-skel-box \{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(bare).toContain("border: 0;");
    expect(bare).toContain("padding: 0;");
    expect(bare).toContain("background: transparent;");
    // 上下の余白は K-1576 の 1 つの決まり（data-inset）だけが持つ
    expect(count(css, /\.k-page-loading-body\[data-inset\] \{/g)).toBe(1);
    // detail の 2 つは skeleton-place.css（幅で替える決まりを持つので分けてある。skeleton.css は px を書かない・K1401-SK-008）
    const placeCss = readFileSync(join(WEB, "components/k/skeleton-place.css"), "utf8");
    const placed = [...rulesOf(css), ...rulesOf(placeCss)].filter((r) => /\[data-place/.test(r.sel));
    expect(placed.map((r) => `${r.media ? "narrow " : ""}${r.sel}`)).toEqual([
      '.k-page-loading-body[data-place="box"] .k-skel-box',
      '.k-page-loading-body[data-inset][data-place="flow"]',
      '.k-page-loading-body[data-inset][data-place="detail"]',
      'narrow .k-page-loading-body[data-inset][data-place="detail"]',
    ]);
    // skeleton.css に残る place の決まりは box と flow の 2 つだけ・skeleton-place.css は detail の 2 つだけ（ほかの決まりを足していない）
    expect(rulesOf(css).filter((r) => /\[data-place/.test(r.sel)).length).toBe(2);
    expect(rulesOf(placeCss).length).toBe(2);
    expect(css).not.toContain("@media (max-width");
    expect(placed.filter((r) => r.media).map((r) => r.media)).toEqual(["@media (max-width: 767px)"]);
    const props = (body: string) =>
      body
        .split(";")
        .map((d) => d.split(":")[0]?.trim() ?? "")
        .filter(Boolean)
        .sort();
    expect(props(placed[0]?.body ?? "")).toEqual(["background", "border", "border-radius", "padding"]);
    // flow は左右の余白を足さないだけ（上下は data-inset の決まりのまま・幅や色を持たない）
    expect(props(placed[1]?.body ?? "")).toEqual(["padding-inline"]);
    expect(valueOf(placed[1]?.body ?? "", "padding-inline")).toBe("0");
    expect(props(placed[2]?.body ?? "")).toEqual(["margin-inline", "max-width", "padding-inline"]);
    expect(props(placed[3]?.body ?? "")).toEqual(["padding-left", "padding-right"]);
    // 生の長さを書かない（トークンと倍の数だけ）
    for (const r of placed.slice(1)) expect(r.body, r.sel).not.toMatch(/\d(px|rem|em|%)/);
  });

  it("K1630-LIB-004 置き場の突き合わせ：読み込み中の表示（<Loading・<LoadingBody・<PageLoading）を出すファイルと数が、表 PLACES と同じ（載っていない所・数が違う所は赤）", () => {
    const now = found();
    const table = Object.fromEntries(Object.entries(PLACES).map(([f, p]) => [f, p.n]));
    expect(Object.keys(now).length, "読んだファイルの数").toBeGreaterThan(40);
    expect(now).toEqual(table);
    const total = Object.values(PLACES).reduce((a, p) => a + p.n, 0);
    expect({ files: Object.keys(PLACES).length, sites: total }).toEqual({ files: 67, sites: 85 });
  });

  it('K1630-LIB-005 表で panel・box・detail・flow と書いた所は、その数だけ place="panel"・place="box"・place="detail"・place="flow" を書いている。page の所は place を書いていない（置き方は表と 1 対 1）。前の書き方 inset を呼ぶ所は無い', () => {
    const bad: string[] = [];
    for (const [file, p] of Object.entries(PLACES)) {
      const src = readFileSync(join(WEB, file), "utf8");
      const wrote = Object.fromEntries(HOLDERS.map((h) => [h, count(src, new RegExp(`\\bplace="${h}"`, "g"))]));
      const want = Object.fromEntries(HOLDERS.map((h) => [h, p[h] ?? 0]));
      if (JSON.stringify(wrote) !== JSON.stringify(want))
        bad.push(`${file}：表は ${holderOf(p)}（${JSON.stringify(want)}）・書いてあるのは ${JSON.stringify(wrote)}`);
      if (HOLDERS.reduce((a, h) => a + (p[h] ?? 0), 0) > p.n)
        bad.push(`${file}：panel・box・detail・flow の数が全部の数 ${p.n} を超えている`);
      // 置く所は place で言う（余白だけを足す前の書き方 inset は、置く側の形を言わないので使わない）
      if (/<(?:LoadingBody|Loading)\b[^>]*\sinset[\s/>=]/.test(src)) bad.push(`${file}：inset を書いている`);
    }
    expect(bad).toEqual([]);
    const by = (h: Holder) =>
      Object.entries(PLACES)
        .filter(([, p]) => holderOf(p) === h)
        .map(([f]) => f);
    expect(by("detail")).toEqual([
      "features/F4/create-ticket/ticket-detail.tsx",
      "features/F4/ticket-peek/peek-host.tsx",
    ]);
    expect(by("box")).toEqual([
      "features/F5/room/done.tsx",
      "features/F7/calendar/calendar-view.tsx",
      "features/F7/gantt/gantt-chart.tsx",
      "features/F7/gantt/gantt-view.tsx",
    ]);
    expect(by("panel")).toEqual(["features/F4/create-ticket/create-ticket.tsx"]);
    expect(by("flow")).toEqual(["features/F6/thread/panel.tsx"]);
  });

  it('K1630-LIB-006 窓の中（data-place="detail"）の左右と幅は、読み終えた詳細の列（notion.css の .k-nticket）と同じ式：広い幅は左右とも「溝＋md」・幅の上限も同じ・中央に置く。767 以下は左「溝＋xs」・右「md＋xs」（溝 --k-ngutter の中身を開いて比べる）', () => {
    const skel = rulesOf(readFileSync(join(WEB, "components/k/skeleton-place.css"), "utf8"));
    const notion = rulesOf(readFileSync(join(WEB, "features/F4/doc/notion/notion.css"), "utf8"));
    const pick = (rules: typeof skel, sel: string, narrow: boolean) =>
      rules.find((r) => r.sel === sel && (r.media !== "") === narrow)?.body ?? "";
    /** 溝の式を開く（calc の入れ子は括弧にする） */
    const open = (value: string, gutter: string) =>
      value.split("var(--k-ngutter)").join(gutter.startsWith("calc(") ? gutter.slice(4) : gutter);
    const wideGutter = valueOf(pick(notion, ":root", false), "--k-ngutter");
    const narrowGutter = valueOf(pick(notion, ":root", true), "--k-ngutter");
    expect(wideGutter, "広い幅の溝").not.toBe("");
    expect(narrowGutter, "767 以下の溝").not.toBe("");
    const DETAIL = '.k-page-loading-body[data-inset][data-place="detail"]';
    // 広い幅：.k-nticket の padding は「上 左右 下」
    const sideWide =
      valueOf(pick(notion, ".k-nticket", false), "padding").match(/^(\S+) (calc\(.+\)) (\S+)$/)?.[2] ?? "";
    expect(sideWide, ".k-nticket の左右の余白（広い幅）").not.toBe("");
    const wide = pick(skel, DETAIL, false);
    expect(valueOf(wide, "padding-inline")).toBe(open(sideWide, wideGutter));
    expect(valueOf(wide, "max-width")).toBe(open(valueOf(pick(notion, ".k-nticket", false), "max-width"), wideGutter));
    expect(valueOf(wide, "margin-inline")).toBe("auto");
    expect(valueOf(pick(notion, ".k-nticket", false), "margin")).toBe("0 auto");
    // 767 以下：.k-nticket の padding は「上 右 下 左」
    const m = valueOf(pick(notion, ".k-nticket", true), "padding").match(/^(\S+) (calc\(.+?\)) (\S+) (calc\(.+\))$/);
    expect(m, ".k-nticket の余白（767 以下）").not.toBeNull();
    const narrow = pick(skel, DETAIL, true);
    expect(valueOf(narrow, "padding-right")).toBe(open(m?.[2] ?? "", narrowGutter));
    expect(valueOf(narrow, "padding-left")).toBe(open(m?.[4] ?? "", narrowGutter));
  });

  it('K1630-LIB-008 流れの箱の中（data-place="flow"）：置く側のやり取りの流れ（thread.css の .k-talk-thread）は上の余白 0・左右の余白をトークンで自分で持ち、幅で替える決まりで左右の余白を替えない。部品は左右の余白を足さない（棒の左右の端＝読み終えたやり取りの左右の端）。読み込み中は流れの箱のすぐ中に flow で置く', () => {
    const thread = rulesOf(readFileSync(join(WEB, "features/F6/thread/thread.css"), "utf8")).filter(
      (r) => r.sel === ".k-talk-thread",
    );
    const base = thread.filter((r) => r.media === "");
    expect(base.length).toBe(1);
    // 余白は「上 左右 下」：上は 0・左右はトークン
    const pad = valueOf(base[0]?.body ?? "", "padding").split(" ");
    expect(pad.length).toBe(3);
    expect(pad[0]).toBe("0");
    expect(pad[1]).toMatch(/^var\(--k-s-[a-z0-9]+\)$/);
    // 幅で替える決まり・ほかの決まりは余白を替えない（替えたら読み込み中と読み終えた後で同じ箱なので端は動かないが、ここで気づく）
    for (const r of thread.filter((x) => x.media !== "")) expect(r.body, r.media).not.toMatch(/padding/);
    const skel = rulesOf(readFileSync(join(WEB, "components/k/skeleton.css"), "utf8"));
    const flow = skel.filter((r) => r.sel === '.k-page-loading-body[data-inset][data-place="flow"]');
    expect(flow.length).toBe(1);
    expect(valueOf(flow[0]?.body ?? "", "padding-inline")).toBe("0");
    // 読み込み中は流れの箱（読み終えた後・空・失敗と同じ箱）のすぐ中
    const src = readFileSync(join(WEB, "features/F6/thread/panel.tsx"), "utf8");
    expect(src).toMatch(/<div className="k-talk-thread">\s*<Loading place="flow" \/>\s*<\/div>/);
  });

  it("K1630-LIB-007 部品を通さない自前の待ち（書いてある aria-busy・字だけの「読み込んでいます」「読み込み中」）は、訳を書いた表 OWN の所だけ（表に無い所・数が違う所は赤。やり取りの欄・つながりのカード・見せる相手の小窓・共有の小窓・ガントの遅く読む間は共通の部品）", () => {
    const table = Object.fromEntries(
      Object.entries(OWN).map(([f, o]) => [
        f,
        { ...(o.busy ? { busy: o.busy } : {}), ...(o.text ? { text: o.text } : {}) },
      ]),
    );
    expect(own()).toEqual(table);
    for (const [f, o] of Object.entries(OWN)) expect(o.why.length, `${f} の訳`).toBeGreaterThan(0);
    for (const gone of [
      "features/F6/thread/panel.tsx",
      "features/F4/links/links-block.tsx",
      "features/F11/share/views.tsx",
      "features/F9/knowledge/dialogs.tsx",
      "features/F7/gantt/gantt-chart.tsx",
    ])
      expect(Object.keys(PLACES), `${gone} は共通の部品の表に載っている`).toContain(gone);
  });
});
