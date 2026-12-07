// K-1356「手当て（hydration）が付く前に押せる」を画面の根で消す形を、字と描いた HTML で止める試験（ブラウザなし）。
// テストの名前の頭の行 ID（K1356-GATE-…）は 11_tickets/K-1356.md の表のマスに 1 対 1 で結ぶ。
// テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { GatedSuspense, HydrationGate } from "@/components/k/hydration-gate";

const WEB = join(dirname(fileURLToPath(import.meta.url)), "..");
const GATE_FILE = "components/k/hydration-gate.tsx";
const SRC_DIRS = ["app", "features", "components"];

function files(dir: string): string[] {
  const out: string[] = [];
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) out.push(...files(p));
    else if (/\.tsx?$/.test(n)) out.push(p);
  }
  return out;
}
const src = () =>
  SRC_DIRS.flatMap((d) => files(join(WEB, d))).map((p) => ({ rel: relative(WEB, p), text: readFileSync(p, "utf8") }));

/** react から Suspense を取り込む・React.Suspense を使うファイル（門の部品を除く） */
export function rawSuspense(list: { rel: string; text: string }[]): string[] {
  return list
    .filter((f) => f.rel !== GATE_FILE)
    .filter((f) => /import\s*\{[^}]*\bSuspense\b[^}]*\}\s*from\s*["']react["']|\bReact\.Suspense\b/.test(f.text))
    .map((f) => f.rel);
}
/** 門の鎖を切る aria-disabled の false（Playwright は祖先をたどる途中で false に当たると止める） */
export function chainBreakers(list: { rel: string; text: string }[]): string[] {
  const rx =
    /aria-disabled=(?:"false"|'false'|\{\s*false\s*\}|\{\s*["']false["']\s*\})|["']aria-disabled["']\s*:\s*(?:false|["']false["'])/;
  return list.filter((f) => rx.test(f.text)).map((f) => f.rel);
}

describe("K-1356 手当ての門", () => {
  it("K1356-GATE-001 根の layout と global-error が、body の中身を HydrationGate で包む（門の部品から取り込む）", () => {
    for (const f of ["app/layout.tsx", "app/global-error.tsx"]) {
      const t = readFileSync(join(WEB, f), "utf8");
      expect(t, f).toMatch(
        /import\s*\{[^}]*\bHydrationGate\b[^}]*\}\s*from\s*["']@\/components\/k\/hydration-gate["']/,
      );
      expect(t, f).toMatch(/<body[^>]*>[\s\S]*<HydrationGate>[\s\S]*<\/HydrationGate>[\s\S]*<\/body>/);
    }
  });

  it("K1356-GATE-002 Suspense の境目は GatedSuspense だけ：react の Suspense を直に使うファイルが 0（app・features・components）", () => {
    const list = src();
    expect(list.length, "読んだファイル（何も読まない回を止める）").toBeGreaterThan(300);
    expect(rawSuspense(list)).toEqual([]);
    // 字の検査そのもの：取り込み・React.Suspense を拾い、門の部品と GatedSuspense だけの物は拾わない
    expect(
      rawSuspense([
        { rel: "a.tsx", text: 'import { Suspense } from "react";' },
        { rel: "b.tsx", text: 'import { useState, Suspense } from "react";' },
        { rel: "c.tsx", text: "return <React.Suspense>x</React.Suspense>;" },
        { rel: "d.tsx", text: 'import { GatedSuspense } from "@/components/k/hydration-gate";' },
        { rel: GATE_FILE, text: 'import { Suspense } from "react";' },
      ]),
    ).toEqual(["a.tsx", "b.tsx", "c.tsx"]);
  });

  it('K1356-GATE-003 サーバーで描いた門：data-k-gate・aria-disabled="true"・class k-gate（components/k/k.css の display: contents）・data-hydrated 無し。中身はそのまま描く', () => {
    const html = renderToString(
      createElement(HydrationGate, null, createElement("button", { type: "button" }, "押す")),
    );
    expect(html).toMatch(/^<div[^>]*data-k-gate=""[^>]*>/);
    expect(html).toMatch(/aria-disabled="true"/);
    expect(html).toMatch(/class="k-gate"/);
    expect(html).not.toMatch(/data-hydrated/);
    expect(html).toContain('<button type="button">押す</button>');
    const s = renderToString(
      createElement(
        GatedSuspense,
        { fallback: createElement("p", null, "待つ") },
        createElement("a", { href: "/x" }, "行く"),
      ),
    );
    expect(s).toMatch(/data-k-gate=""[^>]*>[\s\S]*<a href="\/x">行く<\/a>/);
    expect(s).toMatch(/aria-disabled="true"/);
  });

  it("K1356-GATE-004 門の鎖を切る aria-disabled の false が app・features・components に 0（字の検査は false の 4 つの書き方を拾う）", () => {
    expect(chainBreakers(src())).toEqual([]);
    expect(
      chainBreakers([
        { rel: "a.tsx", text: '<b aria-disabled="false" />' },
        { rel: "b.tsx", text: "<b aria-disabled={false} />" },
        { rel: "c.tsx", text: "<b aria-disabled={'false'} />" },
        { rel: "d.tsx", text: '{ "aria-disabled": false }' },
        { rel: "e.tsx", text: "<b aria-disabled={x || undefined} />" },
      ]),
    ).toEqual(["a.tsx", "b.tsx", "c.tsx", "d.tsx"]);
  });
});
