// K-642「丸い選択・四角い選択の共通の部品（印を字の 1 行目の真ん中にそろえる）と、ずれと直書きを機械で止める」の試験
//   （実 Chrome と、ファイル・検査の道具を読む試験・実装より先に積む）。決まりの正本は ~/.claude/rules/common/design-system.md §9。
//   形（実装の役が作る）：components/k/choice.tsx の Checkbox・Radio・RadioGroup。label が印（ネイティブの input）を包み、
//     印は字の 1 行目の高さの箱の縦の真ん中に置く（字が 2 行以上でも 1 行目）。大きさと間は正本のトークン（DESIGN-kaname.md の choice・choice-box）。
//   直書きの検査：scripts/ci/choice_direct_gate.py（visual-fidelity の写し）と根の choice-gate.json。G47 の段で毎回流す。
//     使い所の置き換えは K-1309〜K-1314 が受け持つ（この葉は検査の設定が正しく、検査が直書きを見つけることだけを見る）。
//   ずれの測り方は tests/_lib/choice-align.mjs（visual-fidelity の scripts/choice_align.mjs の写し・整形だけ違う）の 1 か所。上限は 1px。
//   見本：/dev/k/choice（部品の見本・この葉が作る）。置き場と本番の画面の測りは、受け持ちの表（tests/_lib/choice-leaf.ts）どおり置き換えの葉が持つ。
//   口は呼ばない（網の手前で 599）。本人の Bridge（127.0.0.1:38617）にも届かせない（404）。固定の待ちは使わない。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import {
  CHOICE_ALIGN_LIMIT_PX,
  choiceAlignLines,
  choiceAlignOf,
  measureChoiceAlign,
  type ChoiceAlignResult,
  type ChoiceEdgeBad,
} from "../_lib/choice-align.mjs";
import {
  CHOICE_FILES,
  FIDELITY,
  LEAVES,
  MOCK_FLOWS,
  MOCK_OWNERS,
  fidelityOwner,
  guard,
  open,
  runChoiceGate,
} from "../_lib/choice-leaf";
import { FIDELITY_STATES } from "../_lib/fidelity-states";
import { expectDisabled } from "../_lib/hydrated";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "../../../..");
const WEB = join(HERE, "../..");
const GALLERY = "/dev/k/choice";
const CHOICE_FILE = "apps/web/components/k/choice.tsx";
/** 直書きしてよい例外（部品のほか・理由つき） */
const EXCEPTIONS = [
  "apps/bridge/src/renderer/index.html",
  "apps/web/app/(dev)/dev/fake-login/page.tsx",
  "apps/web/components/k/theme.tsx",
  "apps/web/components/ui/field.tsx",
];

const noComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
const runPy = (args: string[]) =>
  execFileSync("python3", args, { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 300_000 });

/** 正本の components の部品の 1 つの値（例 choice-box の width） */
function designValue(part: string, key: string): string {
  const md = readFileSync(join(ROOT, "04_design/DESIGN-kaname.md"), "utf8");
  const m = md.match(new RegExp(`\\n {2}${part}:[^\\n]*\\n((?: {4}[^\\n]*\\n)+)`));
  expect(m, `DESIGN-kaname.md の components に ${part} が無い`).not.toBeNull();
  const v = m![1]!.match(new RegExp(`^ {4}${key}: *"?([^"\\n#]+?)"? *(?:#.*)?$`, "m"));
  expect(v, `DESIGN-kaname.md の ${part} に ${key} が無い`).not.toBeNull();
  return v![1]!.trim();
}

const fail = (r: ChoiceAlignResult, where: string) => choiceAlignLines(r, where).join("\n");
const gallery = (page: Page) => page.getByRole("main");

// ---- ファイル：直書きの検査・部品の入口・正本とトークン・見た目の検査 ----

test("K642-SRC-001 直書きの検査の設定：根の choice-gate.json が読むのは apps/web の app・components・features と Bridge の窓（apps/bridge/src/renderer）の .tsx・.ts・.html、部品は components/k/choice.tsx だけ、例外は理由つきの 4 つ（dev の fake-login・components/k/theme.tsx・components/ui/field.tsx・Bridge の窓の index.html）だけで、下限 min_files は 100。scripts/ci/choice_direct_gate.py --json を流すと設定の誤りが 0 件（部品が丸と四角の両方を書き、どの例外も今も直に書いている）・読んだファイルが 100 より多い", () => {
  const cfg = JSON.parse(readFileSync(join(ROOT, "choice-gate.json"), "utf8")) as {
    roots: string[];
    extensions: string[];
    component_files: string[];
    exceptions: { path: string; reason: string }[];
    min_files: number;
  };
  expect([...cfg.roots].sort()).toEqual([
    "apps/bridge/src/renderer",
    "apps/web/app",
    "apps/web/components",
    "apps/web/features",
  ]);
  expect([...cfg.extensions].sort()).toEqual([".html", ".ts", ".tsx"]);
  expect(cfg.component_files).toEqual([CHOICE_FILE]);
  expect(cfg.exceptions.map((e) => e.path).sort()).toEqual(EXCEPTIONS);
  for (const e of cfg.exceptions) expect(e.reason.trim().length, `${e.path} の理由`).toBeGreaterThan(10);
  expect(cfg.min_files).toBe(100);
  const r = runChoiceGate();
  expect(r.result, r.out).not.toBeNull();
  expect(r.result!.errors, r.out).toEqual([]);
  expect(r.result!.files).toBeGreaterThan(100);
  const src = noComments(readFileSync(join(ROOT, CHOICE_FILE), "utf8"));
  expect(src).toMatch(/["'`]checkbox["'`]/);
  expect(src).toMatch(/["'`]radio["'`]/);
});

test("K642-SRC-003 直書きの検査が本当に見つける（作り物の木で）：属性の字（type=radio・role=checkbox）・物の形の type・字でない type の input・type より前に矢の関数がある字でない type・中身の読めない spread・type の後ろの spread・外の部品の import を書いたファイルは、8 か所とも「直に書いた」に出て終わり方 1。注の中の字と、spread の後ろに字で書いた type は数えない。設定が無い木は終わり方 2。部品と理由つきの例外だけの木は終わり方 0", () => {
  const tmp = mkdtempSync(join(tmpdir(), "k642-gate-"));
  try {
    const put = (rel: string, body: string) => {
      mkdirSync(dirname(join(tmp, rel)), { recursive: true });
      writeFileSync(join(tmp, rel), body);
    };
    const gate = (root: string) =>
      spawnSync("python3", [join(ROOT, "scripts/ci/choice_direct_gate.py"), "--root", root, "--json"], {
        encoding: "utf8",
      });
    expect(gate(tmp).status, "設定が無い木").toBe(2);
    const cfg = {
      roots: ["src"],
      extensions: [".tsx"],
      component_files: ["src/choice.tsx"],
      exceptions: [{ path: "src/theme.tsx", reason: "見た目の切り替えの札（印と字を並べない）" }],
      forbidden_imports: ["from\\s+[\"']@base-ui/react/(?:checkbox|radio)[\"']"],
      min_files: 1,
    };
    writeFileSync(join(tmp, "choice-gate.json"), JSON.stringify(cfg));
    put("src/choice.tsx", 'export const A = () => <><input type="checkbox" /><input type="radio" /></>;\n');
    put("src/theme.tsx", 'export const T = () => <input type="radio" />;\n');
    put(
      "src/ok.tsx",
      '// <input type="checkbox" /> は注\nexport const O = (rest: object) => <><b /><input {...rest} type="search" /></>;\n',
    );
    const clean = gate(tmp);
    expect(clean.status, clean.stdout).toBe(0);
    put(
      "src/bad.tsx",
      [
        'import { Checkbox } from "@base-ui/react/checkbox";',
        'export const B = () => <><input type="radio" /><div role="checkbox" /></>;',
        'export const C = { type: "checkbox" };',
        "export const D = ({ t }: { t: string }) => <input type={t} />;",
        "export const E = ({ t, f }: { t: string; f: (e: unknown) => void }) => <input onChange={(e) => f(e)} type={t} />;",
        'export const F = ({ t }: { t: string }) => { const kind = { type: t }; return <input className="x" {...kind} />; };',
        'export const G = (rest: object) => <input type="text" {...rest} />;',
        "",
      ].join("\n"),
    );
    const red = gate(tmp);
    expect(red.status, red.stdout).toBe(1);
    const out = JSON.parse(red.stdout) as { direct: string[] };
    expect(
      out.direct.filter((d) => d.startsWith("src/bad.tsx:")),
      red.stdout,
    ).toHaveLength(8);
    for (const line of [5, 6, 7])
      expect(
        out.direct.some((d) => d.startsWith(`src/bad.tsx:${line} `)),
        `${line} 行目（矢の関数の後ろの type・読めない spread・type の後ろの spread）を見落とした`,
      ).toBe(true);
    expect(
      out.direct.some((d) => d.startsWith("src/ok.tsx:")),
      "注と spread の後ろの字の type は数えない",
    ).toBe(false);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test("K642-CI-001 直書きの検査が CI から毎回流れる：scripts/ci/g47.d/K-642.txt に 1 行「python3 scripts/ci/choice_direct_gate.py --root .」があり、作り手で作り直した CI の定義（.github/workflows/v3-gate.yml）の G47 の段の run にその命令が入っている", () => {
  const line = "python3 scripts/ci/choice_direct_gate.py --root .";
  const list = readFileSync(join(ROOT, "scripts/ci/g47.d/K-642.txt"), "utf8")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  expect(list).toContain(line);
  const wf = readFileSync(join(ROOT, ".github/workflows/v3-gate.yml"), "utf8");
  const g47 = wf.split(/\n\s*- name: /).find((s) => s.startsWith('"G47 '));
  expect(g47, "CI の定義に G47 の段が無い").toBeTruthy();
  expect(g47).toContain(line);
});

test("K642-SRC-002 部品の入口 components/k/index.ts が Checkbox・Radio・RadioGroup を ./choice から出す。choice.tsx は label が印（input）を包み、label のクラスに k-choice、印のクラスに k-choice-input を持つ", () => {
  const index = noComments(readFileSync(join(WEB, "components/k/index.ts"), "utf8"));
  const line = index.match(/export\s*\{([^}]*)\}\s*from\s*["']\.\/choice["']/);
  expect(line, "index.ts に ./choice の export が無い").not.toBeNull();
  for (const name of ["Checkbox", "Radio", "RadioGroup"]) expect(line![1]).toMatch(new RegExp(`\\b${name}\\b`));
  const src = noComments(readFileSync(join(ROOT, CHOICE_FILE), "utf8"));
  expect(src).toMatch(/<label[\s\S]*?className=[^>]*k-choice/);
  expect(src).toMatch(/<input[\s\S]*?className=[^>]*k-choice-input/);
});

test("K642-TK-001 正本 DESIGN-kaname.md の components に choice（typography・lineHeight・gap）と choice-box（width・height・margin）が在り、作り手 gen_tokens.py が --k-c-choice-gap・--k-c-choice-box-width・-height・-margin を出す（k-tokens.css が正本どおり・--check が緑）。k.css の .k-choice が gap を、.k-choice-input が width・height・margin をそのトークンで読む", () => {
  for (const k of ["typography", "lineHeight", "gap"]) designValue("choice", k);
  const w = designValue("choice-box", "width");
  const h = designValue("choice-box", "height");
  designValue("choice-box", "margin");
  const tokens = readFileSync(join(WEB, "styles/k-tokens.css"), "utf8");
  for (const t of ["--k-c-choice-gap", "--k-c-choice-box-margin"])
    expect(tokens).toMatch(new RegExp(`${t}:\\s*[^;]+;`));
  expect(tokens).toMatch(new RegExp(`--k-c-choice-box-width:\\s*${w};`));
  expect(tokens).toMatch(new RegExp(`--k-c-choice-box-height:\\s*${h};`));
  expect(runPy(["04_design/gen_tokens.py", "--web", "--check"])).toMatch(/正本どおり/);
  const k = noComments(readFileSync(join(WEB, "components/k/k.css"), "utf8"));
  const rule = (sel: string) => {
    const m = k.match(new RegExp(`(?:^|\\})\\s*${sel.replace(/[.]/g, "\\.")}\\s*\\{([^}]*)\\}`));
    expect(m, `k.css に ${sel} の規則が無い`).not.toBeNull();
    return m![1]!;
  };
  expect(rule(".k-choice")).toMatch(/(?:^|;)\s*gap:\s*var\(--k-c-choice-gap\)/);
  const box = rule(".k-choice-input");
  expect(box).toMatch(/width:\s*var\(--k-c-choice-box-width\)/);
  expect(box).toMatch(/height:\s*var\(--k-c-choice-box-height\)/);
  expect(box).toMatch(/margin:\s*var\(--k-c-choice-box-margin\)/);
});

test("K642-DS-001 design_gate の D1〜D8（--part --scales --usage）が緑：足した部品 choice・choice-box の対応（design-gate.json）が在り、FAIL も「D5 choice」も無い", () => {
  const out = runPy([
    "scripts/ci/design_gate.py",
    "--design",
    "04_design/DESIGN-kaname.md",
    "--mocks",
    "apps/web/components/k",
    "apps/web/features",
    "--css",
    "apps/web/styles/k-tokens.css",
    "--part",
    "--scales",
    "--usage",
    "apps/web",
    "apps/bridge/src",
  ]);
  expect(out).not.toMatch(/\bFAIL\b/);
  expect(out).not.toMatch(/D5 choice/);
});

// ---- 測る関数そのもの（検査が何も見ていないのに緑にならない） ----

test("K642-AL-001 測る関数：ずれた印（字の行より上に寄る四角・素の丸）は bad に出て、行の高さの箱の真ん中に置いた丸（字は 1 つの書体で描く英字）は出ない。見えない印（不透明度 0）は hidden、字の無い印は bare に数え、どれも測った数に入れない", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.setContent(`<style>*{margin:0}body{font:13px/1.6 sans-serif}</style>
<label id="up" style="display:flex;align-items:flex-start;gap:6px;font-size:12px;line-height:2"><input type="checkbox">上に寄る四角</label>
<label id="ok" style="display:grid;grid-template-columns:13px 1fr;gap:8px;align-items:start;font-size:12px;line-height:1.5"><span style="display:flex;align-items:center;height:calc(12px * 1.5)"><input type="radio" name="a" style="width:13px;height:13px"></span><span>centered radio</span></label>
<label id="raw"><input type="radio" name="b" style="width:13px;height:13px;vertical-align:baseline;margin-top:-6px"> 素の丸</label>
<label style="position:relative"><input type="radio" name="c" style="position:absolute;opacity:0">隠した丸</label>
<table><tr><td><input type="checkbox" aria-label="字の無い四角"></td></tr></table>`);
  const r = await page.evaluate(measureChoiceAlign, CHOICE_ALIGN_LIMIT_PX);
  expect(r.measured).toBe(3);
  expect(r.hidden).toBe(1);
  expect(r.bare).toHaveLength(1);
  const bad = r.bad.filter((b) => b.kind === "mid").map((b) => b.where);
  expect(
    bad.some((w) => w.includes("上に寄る四角")),
    fail(r, "data:"),
  ).toBe(true);
  expect(
    bad.some((w) => w.includes("素の丸")),
    fail(r, "data:"),
  ).toBe(true);
  expect(
    bad.some((w) => w.includes("centered radio")),
    fail(r, "data:"),
  ).toBe(false);
  expect(choiceAlignLines(r, "data:")[0]).toContain("3 個を測った");
});

test("K642-AL-002 測る関数（同じ並び）：同じ親の兄弟の行を縦に積んだ列で、印の左端が 1 つだけ 4px 右に寄ると left、同じ字の大きさで印と字の間が 1 つだけ 2px 違うと gap で bad に出る。字の大きさの違う行の間の違い・左端もそろった列・横に並べた行・別の所の単独の行・字の無い印の横並び・字が印の左にある行は bad にしない", async ({
  page,
}) => {
  await page.setViewportSize({ width: 600, height: 1000 });
  const box = (ml: number) => `<input type="checkbox" style="margin:0 0 0 ${ml}px;width:13px;height:13px">`;
  const row = (ml: number, gap: number, text: string, fs = 13) =>
    `<label style="display:flex;align-items:center;gap:${gap}px;font-size:${fs}px">${box(ml)}${text}</label>`;
  const right = (text: string) =>
    `<label style="display:flex;align-items:center;justify-content:space-between;width:300px">${text}${box(0)}</label>`;
  await page.setContent(`<style>*{margin:0}body{font:13px/1.6 sans-serif}section{margin-bottom:12px}</style>
<section>${row(0, 8, "左端の一つめ")}${row(4, 8, "左端が寄る二つめ")}${row(0, 8, "左端の三つめ")}</section>
<section>${row(0, 8, "間の一つめ")}${row(0, 6, "間が狭い二つめ")}</section>
<section>${row(4, 8, "本文の大きさ")}${row(4, 6, "小窓の大きさ", 12)}</section>
<section>${row(4, 8, "そろう一つめ")}${row(4, 8, "そろう二つめ")}<div>${box(4).replace("<input", '<input aria-label="字の無い四角"')}</div></section>
<section style="display:flex;gap:24px">${row(0, 8, "横の一つめ")}${row(4, 8, "横の二つめ")}</section>
<section><div>${row(0, 8, "離れた一つめ")}</div></section><section><div>${row(4, 6, "離れた二つめ")}</div></section>
<section><div><input type="checkbox" aria-label="横の字の無い一" style="margin:0"><input type="checkbox" aria-label="横の字の無い二" style="margin:0 0 0 24px"></div></section>
<section>${right("字が左")}${right("字が左の長い行の字")}</section>`);
  const r = await page.evaluate(measureChoiceAlign, CHOICE_ALIGN_LIMIT_PX);
  const edge = (k: ChoiceEdgeBad["kind"]) => r.bad.filter((b): b is ChoiceEdgeBad => b.kind === k);
  const left = edge("left");
  const gap = edge("gap");
  expect(
    left.map((b) => b.where),
    fail(r, "data:"),
  ).toEqual([expect.stringContaining("左端が寄る二つめ")]);
  expect(left[0]!.diff).toBe(4);
  expect(gap, fail(r, "data:")).toHaveLength(1);
  expect(gap[0]!.names.join("・")).toContain("間が狭い二つめ");
  expect(gap[0]!.diff).toBe(2);
  // 比べる並び（行が 2 つ以上）は 5 つ：左端・間・大きさ違い・そろう・字が左。横・離れた・字の無い印は並びにしない
  expect(r.columns, fail(r, "data:")).toHaveLength(5);
  const all = r.bad.flatMap((b) => ("names" in b ? b.names : [b.where])).join("・");
  for (const ok of [
    "本文の大きさ",
    "小窓の大きさ",
    "そろう一つめ",
    "横の一つめ",
    "離れた二つめ",
    "横の字の無い",
    "字が左",
  ])
    expect(all, fail(r, "data:")).not.toContain(ok);
  // そろう列は字のある 2 行（字の無い印は数えない）。左端も間も 0
  const okCol = r.columns.find((c) => c.names.some((n) => n.includes("そろう一つめ")));
  expect(okCol?.marks).toBe(2);
  expect(okCol?.left).toBe(0);
  expect(okCol?.gap).toBe(0);
  expect(r.leftMax).toBe(4);
  expect(r.gapMax).toBe(2);
  expect(choiceAlignLines(r, "data:").join("\n")).toContain("同じ並びの印の左端から 右へ 4px");
});

// ---- 実ブラウザ：部品の見本 /dev/k/choice ----

for (const w of [375, 1440]) {
  test(`K642-UI-001 部品の見本（${GALLERY}・幅 ${w}）：字のある印を 8 個以上測り、どの印も字の 1 行目の真ん中から ${CHOICE_ALIGN_LIMIT_PX}px 以内。字の無い四角は 1 個以上（bare）`, async ({
    page,
  }) => {
    await guard(page);
    await open(page, GALLERY, w);
    const r = await choiceAlignOf(page);
    expect(r.measured, fail(r, `${GALLERY}@${w}`)).toBeGreaterThanOrEqual(8);
    await expect.poll(() => r.bare.length).toBeGreaterThanOrEqual(1);
    expect(r.bad, fail(r, `${GALLERY}@${w}`)).toEqual([]);
  });
}

test(`K642-UI-002 字が 2 行以上（${GALLERY}・幅 375 の「長い字の四角」[data-choice-demo="wrap"]）：字は 2 行以上に折り返し、印は 1 行目の真ん中から ${CHOICE_ALIGN_LIMIT_PX}px 以内で、字の全部の行の真ん中からは ${CHOICE_ALIGN_LIMIT_PX}px より離れる（1 行目にそろえ、2 行の真ん中に寄らない）`, async ({
  page,
}) => {
  await guard(page);
  await open(page, GALLERY, 375);
  const demo = page.locator('[data-choice-demo="wrap"]');
  await expect(demo).toHaveCount(1);
  const row = await demo.evaluate((el) => {
    const input = el.matches("input") ? el : el.querySelector("input");
    const label = (input as HTMLInputElement).closest("label") as HTMLElement;
    const walker = document.createTreeWalker(label, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!n.textContent?.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      const rects = [...range.getClientRects()].filter((x) => x.width > 0 && x.height > 0);
      const box = (input as HTMLElement).getBoundingClientRect();
      const tops = rects.map((x) => x.top);
      const bottoms = rects.map((x) => x.bottom);
      return {
        lines: new Set(tops.map((t) => Math.round(t))).size,
        box: box.top + box.height / 2,
        first: rects[0]!.top + rects[0]!.height / 2,
        block: (Math.min(...tops) + Math.max(...bottoms)) / 2,
      };
    }
    return null;
  });
  expect(row, "長い字の四角の字が無い").not.toBeNull();
  expect(row!.lines).toBeGreaterThanOrEqual(2);
  expect(Math.abs(row!.box - row!.first)).toBeLessThanOrEqual(CHOICE_ALIGN_LIMIT_PX);
  expect(Math.abs(row!.box - row!.block)).toBeGreaterThan(CHOICE_ALIGN_LIMIT_PX);
});

test(`K642-UI-003 キーボードと読み上げ（${GALLERY}・幅 1440）：四角「一行の字」は名前どおりに読め、焦点を当てて Space で外れ、もう一度で付く。丸の組は役目 group・名前「丸い選択の組」で「ひとつめ」に印。焦点を当てて ↓ で「ふたつめ」、もう一度 ↓ で押せない「みっつめ」を飛ばして「ひとつめ」に戻る`, async ({
  page,
}) => {
  await guard(page);
  await open(page, GALLERY, 1440);
  const one = gallery(page).getByRole("checkbox", { name: "一行の字", exact: true });
  await expect(one).toBeChecked();
  await one.focus();
  await page.keyboard.press("Space");
  await expect(one).not.toBeChecked();
  await page.keyboard.press("Space");
  await expect(one).toBeChecked();
  const group = gallery(page).getByRole("group", { name: "丸い選択の組", exact: true });
  const first = group.getByRole("radio", { name: "ひとつめ", exact: true });
  const second = group.getByRole("radio", { name: /^ふたつめ/ });
  const third = group.getByRole("radio", { name: "みっつめ", exact: true });
  await expect(first).toBeChecked();
  await expectDisabled(third);
  await first.focus();
  await page.keyboard.press("ArrowDown");
  await expect(second).toBeChecked();
  await expect(second).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(first).toBeChecked();
  await expect(third).not.toBeChecked();
});

test(`K642-UI-004 押せない形（${GALLERY}・幅 1440）：四角「押せない四角」は押せず、字を押しても印は変わらない。label の指の形は not-allowed、印の不透明度は正本の input-disabled の値（--k-c-input-disabled-opacity）`, async ({
  page,
}) => {
  await guard(page);
  await open(page, GALLERY, 1440);
  const off = gallery(page).getByRole("checkbox", { name: "押せない四角", exact: true });
  await expectDisabled(off);
  const before = await off.isChecked();
  await gallery(page).getByText("押せない四角", { exact: true }).click({ force: true });
  expect(await off.isChecked()).toBe(before);
  const look = await off.evaluate((el) => {
    const label = el.closest("label") as HTMLElement;
    const token = getComputedStyle(document.documentElement).getPropertyValue("--k-c-input-disabled-opacity").trim();
    return { cursor: getComputedStyle(label).cursor, opacity: getComputedStyle(el).opacity, token };
  });
  expect(look.cursor).toBe("not-allowed");
  expect(look.token, "--k-c-input-disabled-opacity が無い").not.toBe("");
  expect(Number(look.opacity)).toBeCloseTo(Number(look.token), 3);
});

// ---- 受け持ちの表：置き場の流れと突き合わせの組は、どれも置き換えの葉のどれかが測る ----

test("K642-UI-005 置き場の流れ（app/(dev)/dev/mock の下に page.tsx を持つフォルダ）が 1 つ以上で、どの流れにも測る葉（tests/_lib/choice-leaf.ts の MOCK_OWNERS・K-1309〜K-1314 のどれか）があり、表に載った流れはどれもフォルダが在る（受け持ちの無い流れを残さない・無い流れを表に残さない）", () => {
  expect(MOCK_FLOWS.length).toBeGreaterThan(0);
  const orphan = MOCK_FLOWS.filter((f) => !(f in MOCK_OWNERS));
  expect(orphan, `測る葉の無い置き場の流れ：${orphan.join("・")}`).toEqual([]);
  const gone = Object.keys(MOCK_OWNERS).filter((f) => !MOCK_FLOWS.includes(f));
  expect(gone, `フォルダの無い流れが表に残っている：${gone.join("・")}`).toEqual([]);
  for (const o of Object.values(MOCK_OWNERS)) expect(LEAVES).toContain(o);
  expect(Object.values(MOCK_OWNERS)).not.toContain("K-642");
});

test("K642-UI-008 本番の画面の組（04_design/fidelity.json の入れた組）が 1 つ以上で、consent-terms と return-modal を含み、どの組も画面を整える道具（FIDELITY_STATES）と測る葉（fidelityOwner・K-1309 か K-1311）を持つ", () => {
  expect(FIDELITY.length).toBeGreaterThan(0);
  expect(FIDELITY.map((g) => g.id)).toEqual(expect.arrayContaining(["consent-terms", "return-modal"]));
  for (const g of FIDELITY) {
    expect(FIDELITY_STATES[g.state], `${g.id} の state ${g.state}`).toBeTruthy();
    expect(["K-1309", "K-1311"]).toContain(fidelityOwner(g.id));
  }
});

test("K642-UI-006 受け持ちの表 CHOICE_FILES：どのファイルも在り、葉（K-642・K-1309〜K-1315）を持ち、測る頁が 1 つ以上か、測らない訳（10 字より長い）を持つ。mock の頁は在る流れ・fid の頁は入れた組を指す。描くファイル（測る頁を持つ物）はどれも印の目印 mark（data-choice の値・英小文字と数字と -）を持ち、mark は 2 つのファイルで重ならず、描かないファイルは持たない。どの mark の字も apps の中で自分のファイルのほかに書かれていない（apps の各 test・tests を除く）。直書きの検査が今出すファイルはどれも表に載る（表に無いファイルの直書きを残さない）", () => {
  const files = Object.keys(CHOICE_FILES);
  expect(files.length, "表の行が少ない").toBeGreaterThanOrEqual(50);
  for (const f of files) {
    const e = CHOICE_FILES[f]!;
    expect(LEAVES, f).toContain(e.leaf);
    expect(() => readFileSync(join(ROOT, f)), `${f} が無い`).not.toThrow();
    if (e.pages.length === 0) expect((e.norender ?? "").trim().length, `${f} に頁も訳も無い`).toBeGreaterThan(10);
    for (const p of e.pages) {
      if (p.kind === "mock") expect(MOCK_FLOWS, `${f} の頁 ${p.flow}`).toContain(p.flow);
      if (p.kind === "fid")
        expect(
          FIDELITY.map((g) => g.id),
          `${f} の組 ${p.id}`,
        ).toContain(p.id);
    }
  }
  const marks = files
    .filter((f) => CHOICE_FILES[f]!.pages.length > 0)
    .map((f) => [f, CHOICE_FILES[f]!.mark ?? ""] as const);
  for (const [f, m] of marks) expect(m, `${f} に mark が無い`).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
  for (const f of files.filter((x) => CHOICE_FILES[x]!.pages.length === 0))
    expect(CHOICE_FILES[f]!.mark, `${f} は描かないのに mark を持つ`).toBeUndefined();
  const dup = marks.map(([, m]) => m).filter((m, i, all) => all.indexOf(m) !== i);
  expect(dup, `mark が重なる：${dup.join("・")}`).toEqual([]);
  for (const [f, m] of marks) {
    const g = spawnSync("git", ["grep", "-l", "-F", `"${m}"`, "--", "apps", ":!apps/*/tests/**", ":!apps/*/test/**"], {
      cwd: ROOT,
      encoding: "utf8",
    });
    const other = g.stdout.split("\n").filter((x) => x && x !== f);
    expect(other, `mark ${m}（${f} の物）をほかのファイルが書いている`).toEqual([]);
  }
  const r = runChoiceGate();
  expect(r.result, r.out).not.toBeNull();
  const orphan = [...new Set(r.result!.direct.map((d) => d.split(":")[0]!))].filter((f) => !(f in CHOICE_FILES));
  expect(orphan, `表に無いファイルの直書き：\n${orphan.join("\n")}`).toEqual([]);
});
