// K-1576「読み込み中の表示を、全部の頁で 1 つの部品と 1 つの置き方にそろえる」の形の試験（ブラウザなし）。
//   行 ID（K1576-LIB-…）は 11_tickets/K-1576.md の表と 1 対 1。置かれた位置そのものは実際の画面で測る（apps/web/tests/k/k1576-loading-placement.spec.ts）。
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LoadingBody, PageLoading } from "@/components/k/skeleton";

const WEB = join(dirname(fileURLToPath(import.meta.url)), "..");
const count = (html: string, re: RegExp) => (html.match(re) ?? []).length;

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (n === "node_modules" || n === ".next" || n === "tests" || n === "test") return [];
    return statSync(p).isDirectory() ? sources(p) : /\.tsx$/.test(n) ? [p] : [];
  });
}

describe("K-1576 読み込み中の部品と置き方", () => {
  it("K1576-LIB-001 LoadingBody：inset を渡すと根に data-inset が付く・渡さなければ付かない（部品はどちらも .k-page-loading-body の 1 つ）", () => {
    const plain = renderToString(createElement(LoadingBody));
    const inset = renderToString(createElement(LoadingBody, { inset: true, shape: "lines" }));
    expect(plain).not.toContain("data-inset");
    expect(inset).toContain('data-inset=""');
    expect(count(plain, /class="k-page-loading-body"/g)).toBe(1);
    expect(count(inset, /class="k-page-loading-body"/g)).toBe(1);
  });

  it("K1576-LIB-002 PageLoading：題名を渡さないと見出し h1 の字の所が棒・頁の枠（.k-root.k-page）に data-k-page-loading・label は読み上げの字になる。題名を渡すと h1 はその字で棒は入らない", () => {
    const none = renderToString(createElement(PageLoading, { label: "確かめています…" }));
    expect(none).toMatch(/<h1[^>]*><span class="k-skel-bar"[^>]*data-w="short"/);
    expect(none).toMatch(/<section class="k-root k-page"[^>]*data-k-page-loading=""/);
    expect(none).toContain("確かめています…");
    expect(count(none, /class="k-page-loading-body"/g)).toBe(1);
    const titled = renderToString(createElement(PageLoading, { title: "届いた依頼", shape: "list" }));
    expect(titled).toMatch(/<h1[^>]*>届いた依頼<\/h1>/);
    expect(count(titled, /class="k-skel-box"/g)).toBe(3);
  });

  it("K1576-LIB-003 棒の包みの CSS：置かれた所の幅いっぱい（width: stretch と前の書き方 2 つ）・min-width 0・data-inset のときだけ余白（トークン）", () => {
    const css = readFileSync(join(WEB, "components/k/skeleton.css"), "utf8");
    const body = /\.k-page-loading-body \{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(body).toMatch(/width: -moz-available;\s*width: -webkit-fill-available;\s*width: stretch;/);
    expect(body).toContain("min-width: 0;");
    expect(body).toContain("box-sizing: border-box;");
    const inset = /\.k-page-loading-body\[data-inset\] \{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(inset).toMatch(/padding: var\(--k-s-md\) var\(--k-s-lg\) var\(--k-s-lg\);/);
  });

  it("K1576-LIB-004 運営の頁（features/F12/ops・ops2・ops-plan-mcp の *-screen.tsx）に、答えを待つ間（isPending）を何も描かずに返す所が無い（外枠の口 shell を待つ所は入れ物が棒を出すので除く）", () => {
    const files = ["ops", "ops2", "ops-plan-mcp"]
      .flatMap((d) => sources(join(WEB, "features/F12", d)))
      .filter((f) => /-screen\.tsx$/.test(f));
    expect(files.length, "読んだファイル").toBeGreaterThanOrEqual(15);
    const bad = files.flatMap((f) =>
      readFileSync(f, "utf8")
        .split("\n")
        .map((line, i) => ({ line, at: `${relative(WEB, f)}:${i + 1}` }))
        .filter(({ line }) => /isPending/.test(line) && /return null/.test(line) && !/\bshell\.isPending\b/.test(line))
        .map(({ at }) => at),
    );
    expect(bad).toEqual([]);
  });
});
