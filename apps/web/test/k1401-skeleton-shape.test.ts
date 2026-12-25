// K-1401「読み込み中は棒にする（部品 LoadingBody・PageLoading・NavSkel・SkelBar）・共通の Loading を棒にし、入口の箱と小さな箱は積み石（BrandLoading）のまま」の形の試験（ブラウザなし）。
//   行 ID（K1401-SK-…）は 11_tickets/K-1401.md の表と 1 対 1。部品は components/k/skeleton.tsx と states.tsx（K-1401 が作る・替える）。
//   テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LoadingBody, NavSkel, PageLoading, SkelBar } from "@/components/k/skeleton";
import { BrandLoading, Loading } from "@/components/k/states";

const WEB = join(dirname(fileURLToPath(import.meta.url)), "..");
const count = (html: string, re: RegExp) => (html.match(re) ?? []).length;
const BAR = /class="k-skel-bar"/g;
// 積み石（BrandLoading）のまま残すファイル（外枠の無い入口の箱 6・ゲストのポータル 1・探す箱・鈴の箱・見本・下絵）。外枠の中の頁は 1 つも入らない
//   K-1576：届いた依頼（features/F11/requests/requests-page.tsx）は社内の外枠の中の頁なので、この表から外して棒（PageLoading）に替えた
const BRAND_FILES = [
  "app/(dev)/dev/k/states/states.tsx",
  "app/(dev)/dev/mock/f1/consent-v105.tsx", // K-1515 の決め（AI をつなぐ許可の画面の下絵・cutfix-b1 で足した）
  "app/(dev)/dev/mock/f11/render-cu-rq.tsx",
  "features/F1/consent-terms/consent-terms.tsx",
  "features/F1/help/help-view.tsx",
  "features/F1/sign-up/auth-loading.tsx",
  "features/F1/sign-up/signup-form.tsx",
  "features/F1/sign-up/signup-waiting.tsx",
  "features/F1/verify-email/verify-link.tsx",
  "features/F11/portal/home.tsx",
  "features/F7/notice/notice-body.tsx",
  "features/F7/search/search-panel.tsx",
  "features/oauth-consent/views.tsx", // K-1515 の決め（AI をつなぐ許可の画面・外枠の無い入口の箱・cutfix-b1 で足した）
].sort();

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (n === "node_modules" || n === ".next" || n === "tests" || n === "test") return [];
    return statSync(p).isDirectory() ? sources(p) : /\.tsx?$/.test(n) ? [p] : [];
  });
}

describe("K-1401 読み込み中の棒", () => {
  it("K1401-SK-001 LoadingBody（既定 table）：箱 1 つに頭の行と 6 行・棒は読み上げない（aria-hidden）・読み上げは status「読み込んでいます…」1 回・aria-busy=true・data-state=loading", () => {
    const html = renderToString(createElement(LoadingBody));
    expect(count(html, /class="k-skel-box"/g)).toBe(1);
    expect(count(html, /class="k-skel-row"/g)).toBe(7);
    expect(count(html, /role="status"/g)).toBe(1);
    expect(html).toContain("読み込んでいます…");
    expect(html).toMatch(
      /class="k-page-loading-body"[^>]*aria-busy="true"|aria-busy="true"[^>]*class="k-page-loading-body"/,
    );
    expect(html).toContain('data-state="loading"');
    expect(count(html, BAR)).toBe(
      count(html, /class="k-skel-bar"[^>]*aria-hidden="true"|aria-hidden="true"[^>]*class="k-skel-bar"/g),
    );
  });

  it("K1401-SK-002 LoadingBody の形：list は箱 3 つ・lines は箱なしで棒 5 本。label を渡すと読み上げの字がそれになる", () => {
    const list = renderToString(createElement(LoadingBody, { shape: "list" }));
    expect(count(list, /class="k-skel-box"/g)).toBe(3);
    const lines = renderToString(createElement(LoadingBody, { shape: "lines", label: "木を読んでいます…" }));
    expect(count(lines, /class="k-skel-box"/g)).toBe(0);
    expect(count(lines, BAR)).toBe(5);
    expect(lines).toContain("木を読んでいます…");
    expect(lines).not.toContain(">読み込んでいます…<");
  });

  it("K1401-SK-003 PageLoading：見出し h1 に題名・その下に LoadingBody。head を渡すとその頭を出す", () => {
    const html = renderToString(createElement(PageLoading, { title: "メンバー" }));
    expect(html).toMatch(/<h1[^>]*>メンバー<\/h1>/);
    expect(html).toContain("k-page-loading-body");
    const own = renderToString(createElement(PageLoading, { head: createElement("header", { id: "own" }, "頭") }));
    expect(own).toContain('id="own"');
  });

  it("K1401-SK-004 NavSkel と SkelBar：点の棒＋幅の棒（aria-hidden）・幅は data-w", () => {
    const nav = renderToString(createElement(NavSkel, { w: "wide" }));
    expect(nav).toContain("k-nav-skel");
    expect(nav).toContain('data-w="dot"');
    expect(nav).toContain('data-w="wide"');
    expect(renderToString(createElement(SkelBar, { w: "chip" }))).toContain('data-w="chip"');
  });

  it("K1401-SK-005 共通の Loading は待たずに棒（LoadingBody・lines）を出し、積み石の印を出さない。label は読み上げの字・shape を渡せる", () => {
    const html = renderToString(createElement(Loading, { label: "やったことを読んでいます…" }));
    expect(html).toContain("k-page-loading-body");
    expect(count(html, /class="k-skel-box"/g)).toBe(0);
    expect(html).toContain("やったことを読んでいます…");
    expect(html).not.toContain("k-brand-loading");
    expect(count(renderToString(createElement(Loading, { shape: "table" })), /class="k-skel-box"/g)).toBe(1);
  });

  it("K1401-SK-006 BrandLoading（入口の箱・小さな箱）は今の形：delayMs=0 で積み石と字、既定（3 秒）は最初の描きで字も印も出さない", () => {
    const now = renderToString(createElement(BrandLoading, { delayMs: 0 }));
    expect(now).toContain('data-state="loading"');
    expect(now).toContain("k-brand-loading");
    expect(now).toContain("読み込んでいます…");
    const later = renderToString(createElement(BrandLoading));
    expect(later).not.toContain("k-brand-loading");
    expect(later).not.toContain("読み込んでいます…");
  });

  it("K1401-SK-007 Loading に delayMs を渡す所が本番のコードと下絵に 1 つも無い（待ちは BrandLoading だけ）。BrandLoading を使うファイルは入口の箱・ゲストのポータル・探す箱・鈴の箱・見本・下絵・AI をつなぐ許可の画面と下絵（K-1515）の 13 ファイルとちょうど同じで、その 13 ファイルに共通の Loading は残っていない", () => {
    const files = sources(join(WEB, "app")).concat(sources(join(WEB, "features")), sources(join(WEB, "components")));
    expect(files.length, "読んだファイル").toBeGreaterThan(300);
    const bad = files
      .filter((f) => /<Loading\b[^>]*delayMs/.test(readFileSync(f, "utf8")))
      .map((f) => relative(WEB, f));
    expect(bad).toEqual([]);
    const brand = files
      .filter((f) => /<BrandLoading\b/.test(readFileSync(f, "utf8")))
      .map((f) => relative(WEB, f))
      .filter((f) => f !== "components/k/states.tsx")
      .sort();
    expect(brand).toEqual(BRAND_FILES);
    const left = BRAND_FILES.filter((f) => /<Loading\b/.test(readFileSync(join(WEB, f), "utf8")));
    expect(left, "積み石のまま残すファイルに共通の Loading が残っている").toEqual([]);
  });

  it("K1401-SK-008 棒の CSS：値はトークンだけ（生の色と px が無い・割合は 100% だけで、棒の長さ 70%・45% は部品のトークン --k-c-skel-bar-wide-width・--k-c-skel-bar-half-width を読む）・design-gate.json の部品に skel-bar-wide・skel-bar-half のセレクタ・明滅は opacity だけ・動きを減らす設定で止める", () => {
    const css = readFileSync(join(WEB, "components/k/skeleton.css"), "utf8");
    const plain = css.replace(/\/\*[\s\S]*?\*\//g, "");
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(/);
    expect(plain).not.toMatch(/\b\d+px\b/);
    const values = [...plain.replace(/@keyframes[^{]*\{[\s\S]*?\n\}/g, "").matchAll(/:\s*([^;{}]+);/g)].map(
      (m) => m[1]!,
    );
    expect(values.length, "読んだ値").toBeGreaterThan(10);
    expect(values.flatMap((v) => v.match(/\d*\.?\d+%/g) ?? []).filter((p) => p !== "100%")).toEqual([]);
    expect(plain).toMatch(/\.k-skel-bar\[data-w="wide"\]\s*\{[^}]*width:\s*var\(--k-c-skel-bar-wide-width\)/);
    expect(plain).toMatch(/\.k-skel-bar\[data-w="half"\]\s*\{[^}]*width:\s*var\(--k-c-skel-bar-half-width\)/);
    const gate = JSON.parse(readFileSync(join(WEB, "../../design-gate.json"), "utf8")) as {
      component_selectors: Record<string, unknown>;
    };
    expect(gate.component_selectors["skel-bar-wide"]).toBe('.k-skel-bar[data-w="wide"]');
    expect(gate.component_selectors["skel-bar-half"]).toBe('.k-skel-bar[data-w="half"]');
    const kf = /@keyframes k-skel-pulse\s*\{([\s\S]*?)\n\}/.exec(css)?.[1] ?? "";
    expect(kf).toMatch(/opacity/);
    expect(kf).not.toMatch(/transform|width|height|top|left|margin/);
    expect(css).toMatch(/prefers-reduced-motion:\s*reduce\)[\s\S]*?\.k-skel-bar\s*\{[^}]*animation:\s*none/);
  });
});
