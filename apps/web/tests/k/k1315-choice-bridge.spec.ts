// K-1315「丸い選択・四角い選択を共通の部品に替える：Bridge の窓の「AI が使うブラウザ」」の試験（実装より先に積む・K-642 の切る段から分けた葉・2026-11-29 精査の差し戻しで直した）。
//   決まりの正本：~/.claude/rules/common/design-system.md §9。部品（Checkbox・Radio・RadioGroup）は K-642 が作る（depends_on）。
//   直書きの検査は scripts/ci/choice_direct_gate.py（K-642 が写す）。測る関数は tests/_lib/choice-align.mjs、道具と受け持ちの表は tests/_lib/choice-leaf.ts。
//   1 つの置き場に別の葉の物が出ても、印の目印（data-choice の mark・受け持ちの表 CHOICE_FILES）でこの葉の物だけを測る（ほかの葉の印は見えなくしてから測る）。受け持ちのファイルごとに数える頁で 1 個以上
//   口は呼ばない（網の手前で 599・本人の Bridge は 404）。固定の待ちは使わない。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { expect, test } from "@playwright/test";
import {
  CHOICE_FILES,
  filesOf,
  measurePage,
  missingFiles,
  pageName,
  pageReaches,
  pagesOf,
  ROOT,
  runChoiceGate,
} from "../_lib/choice-leaf";

const ME = "K-1315" as const;
/** この葉が置き換えるファイル（受け持ちの表 CHOICE_FILES・本線 b05d95102c の直書きの検査の当たり） */
const FILES = filesOf(ME);
const PAGES = pagesOf(ME);

test(`K1315-SRC-001 受け持ちの 1 ファイル（Bridge の窓 apps/bridge/src/renderer/index.html）が在り、直書きの検査（choice_direct_gate.py・K-642 の設定で Bridge の窓も読む）では理由つきの例外として数えられ（React の部品を読めない素の HTML）、直に書いた所の一覧には出ない`, () => {
  expect(FILES, "受け持ちの表の K-1315 のファイルの数").toEqual(["apps/bridge/src/renderer/index.html"]);
  expect(existsSync(join(ROOT, FILES[0]!))).toBe(true);
  const r = runChoiceGate();
  expect(r.result, r.out).not.toBeNull();
  expect(r.result!.exceptions, "Bridge の窓が例外として数えられていない").toContain(FILES[0]);
  expect(r.result!.direct.filter((d) => d.startsWith(`${FILES[0]}:`))).toEqual([]);
});

test(`K1315-SRC-002 Bridge の窓の丸 3 個（name=browser）は、どれも部品と同じ形：label.choice の中に印の箱 span.choice-box（その中に input.choice-input・目印 data-choice="bridge-window-browser"）と字 span.choice-text。タグの中と間の空白・改行は問わない（整え方に依らない）。窓の style は .choice を 2 列の格子・上にそろえ、.choice-box の高さを calc(var(--text-body) * var(--lh-body)) にし、中の印を縦の真ん中に置く`, () => {
  const html = readFileSync(join(ROOT, "apps/bridge/src/renderer/index.html"), "utf8");
  const tag = (name: string, attrs: string) => `<${name}\\s+${attrs}\\s*>`;
  const input = /<input\b([^>]*?)\/?>/g;
  const rx = new RegExp(
    `${tag("label", 'class="choice"')}\\s*${tag("span", 'class="choice-box"')}\\s*(<input\\b[^>]*>)\\s*</span\\s*>\\s*${tag("span", 'class="choice-text"')}`,
    "g",
  );
  const values = [...html.matchAll(rx)].map((m) => {
    const attrs = m[1]!;
    expect(attrs, "印の input の形").toMatch(/\bclass="choice-input"/);
    expect(attrs).toMatch(/\btype="radio"/);
    expect(attrs).toMatch(/\bname="browser"/);
    expect(attrs, "目印").toMatch(/\bdata-choice="bridge-window-browser"/);
    return /\bvalue="([a-z]+)"/.exec(attrs)?.[1];
  });
  expect(values.sort()).toEqual(["chrome", "dedicated", "off"]);
  expect([...html.matchAll(input)].filter((m) => /type="radio"/.test(m[1]!)).length, "丸の数").toBe(3);
  const style = /<style>([\s\S]*?)<\/style>/.exec(html)?.[1] ?? "";
  const rule = (sel: string) =>
    new RegExp(`(?:^|[}\\s])${sel.replace(/\./g, "\\.")}\\s*\\{([^}]*)\\}`).exec(style)?.[1] ?? "";
  expect(rule(".choice"), ".choice の決まり").toMatch(/display:\s*grid/);
  expect(rule(".choice"), ".choice の決まり").toMatch(/align-items:\s*start/);
  expect(rule(".choice-box"), ".choice-box の決まり").toMatch(
    /height:\s*calc\(var\(--text-body\)\s*\*\s*var\(--lh-body\)\)/,
  );
  expect(rule(".choice-box"), ".choice-box の決まり").toMatch(/align-items:\s*center/);
});

test(`K1315-UI-003 Bridge の窓の丸は押すと選ばれる（1440・素の HTML）：「Bridge 専用のブラウザ」の行（label.choice）を押すと、その丸だけが印つき`, async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(pathToFileURL(join(ROOT, "apps/bridge/src/renderer/index.html")).href);
  await page.locator("label.choice", { hasText: "Bridge 専用のブラウザ" }).click();
  await expect(page.locator('input[name="browser"][value="dedicated"]')).toBeChecked();
  await expect(page.locator('input[name="browser"]:checked')).toHaveCount(1);
});

test(`K1315-UI-001 受け持ちのファイルの測る頁：どのファイルも測る頁を 1 つ以上持つか描かない訳（10 字より長い）を持ち、どの頁もそのファイルに届く（置き場は流れのフォルダから・開発用の頁はその頁のソースから import をたどる・組は fidelity.json の入れた組・頁のソースが在る）。測る頁が 1 つ以上`, () => {
  const none: string[] = [];
  for (const f of FILES) {
    const e = CHOICE_FILES[f]!;
    if (e.pages.length === 0) {
      if ((e.norender ?? "").trim().length <= 10) none.push(`${f}：測る頁も訳も無い`);
      continue;
    }
    for (const p of e.pages) {
      if (p.kind === "page" && !existsSync(join(ROOT, p.source.split("?")[0]!)))
        none.push(`${f}：頁のソース ${p.source} が無い`);
      else if (!pageReaches(p, f)) none.push(`${f}：${pageName(p)} から届かない`);
    }
  }
  expect(none, none.join("\n")).toEqual([]);
  expect(PAGES.length).toBeGreaterThan(0);
});

for (const { page: cp, files, why } of PAGES) {
  test(`K1315-UI-002 ${pageName(cp)}（${why}）：${cp.kind === "mock" ? "索引のリンクの先の全部の状態を" : "頁を"}幅 1440 と 375 で、この葉の印だけを測り、印の縦の真ん中・同じ並びの左端・印と字の間の 1px 超えが 0。この頁で数えるファイルごとに、そのファイルの印（data-choice の mark・不透明度 0 も数える）が幅 1440 で 1 個以上`, async ({
    page,
  }) => {
    test.setTimeout(600_000);
    const r = await measurePage(page, cp, ME);
    test.info().annotations.push({ type: "測った印", description: `${r.pages} 状態・${JSON.stringify(r.seen)}` });
    expect(r.bad, r.bad.join("\n")).toEqual([]);
    const miss = missingFiles(files, r.seen);
    expect(
      miss,
      `${pageName(cp)} に印が 1 個も出ないファイル（選択が消えた・data-choice を付け忘れた）：\n${miss.join("\n")}`,
    ).toEqual([]);
  });
}
