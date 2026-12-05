// K-1440「書く欄の縁に色を付けない（R2・D-128.193）」の字の検査（ブラウザ不要・CSS と画面のファイルを読む）。
//   決め：書く欄（文字の欄・本文の箱・探す欄・確認のコードの箱・AI と話す欄）の焦点の規則（:focus・:focus-visible・:focus-within）は、
//   縁・輪・影に色を付けない。焦点の規則が書く欄に書いてよいのは、輪を消す（outline: 0 / none）ことと、縁を焦点の無いときの線の色（--k-line-strong・--k-line）に保つことだけ。
//   押す物（ボタン・四角・丸・札）の焦点の輪（:focus-visible・キーボードのときだけ）はそのまま。
//   新しく書く欄を足す人も、この検査で焦点の色を付けられない（書く欄の名前の表 WRITE_SELECTORS に足す）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const WEB = join(dirname(fileURLToPath(import.meta.url)), "..");
const ROOT = join(WEB, "../..");

interface Rule {
  file: string;
  sel: string;
  body: string;
}
/** apps/web の全部の CSS（git に在る物と、まだ入れていない新しい物）の規則（@media の中も・注は消す） */
function rules(): Rule[] {
  const files = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "apps/web/*.css"], {
    cwd: ROOT,
    encoding: "utf8",
  })
    .split("\n")
    .filter((f) => f && !f.includes("node_modules") && !f.includes("/.next/"));
  const out: Rule[] = [];
  for (const f of [...new Set(files)]) {
    const src = readFileSync(join(ROOT, f), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    for (const m of src.matchAll(/([^{}]*)\{([^{}]*)\}/g))
      out.push({ file: f, sel: m[1]!.replace(/\s+/g, " ").trim(), body: m[2]! });
  }
  return out;
}

/** 書く欄を指す名前（選び方の一部に含まれれば書く欄の規則） */
const WRITE_SELECTORS = [
  ".k-input",
  ".k-search-field",
  ".k-search label",
  ".k-search input",
  ".k-f4d-editor",
  ".k-f4d-pm",
  ".k-f10m-pick",
  ".k-talk-box",
  ".k-login-code-box",
  ".composer",
  ".cbox",
  "textarea",
  "contenteditable",
];
const FOCUS = /:focus(-visible|-within)?\b/;
/** 焦点の規則の 1 つの宣言が、色を付けない形か */
function neutral(prop: string, value: string): boolean {
  const v = value.trim();
  if (/^outline(-style|-width)?$/.test(prop)) return /^(0|none|0px|none !important|0 !important)$/.test(v);
  if (prop === "outline-offset") return true;
  if (prop === "border-color" || /^border-(top|right|bottom|left)-color$/.test(prop))
    return /^var\(--k-line(-strong)?\)$/.test(v);
  if (prop === "box-shadow") return v === "none";
  if (prop === "border" || /^border-(top|right|bottom|left)$/.test(prop))
    return /var\(--k-line(-strong)?\)/.test(v) && !/primary|focus|ring|chip-on/.test(v);
  return true;
}
/** 字を打たない input の型（押す物か見えない物）。画面の試験 k1440-write-focus.spec.ts の WRITE が外す型と同じ */
const PRESS_INPUT_TYPES = [
  "checkbox",
  "radio",
  "hidden",
  "range",
  "color",
  "file",
  "button",
  "submit",
  "reset",
  "image",
];
/** 選び方を一番外の「,」だけで分ける（:is(…, …)・:not(…) の中の「,」では分けない） */
function topLevel(sel: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = "";
  for (const ch of sel) {
    if (ch === "(") depth += 1;
    if (ch === ")") depth -= 1;
    if (ch === "," && depth === 0) {
      out.push(cur.trim());
      cur = "";
    } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
const decls = (body: string): [string, string][] =>
  body
    .split(";")
    .map((d) => d.split(":"))
    .filter((p) => p.length >= 2)
    .map((p) => [p[0]!.trim(), p.slice(1).join(":").trim()]);

describe("K-1440 書く欄の焦点", () => {
  const all = rules();

  it("K1440-CS-001 apps/web の CSS の焦点の規則のうち、書く欄の名前（WRITE_SELECTORS）を選び方に含む物は、縁・輪・影に色を付けない（輪は 0 か none・縁の色は --k-line-strong か --k-line・影は none）。押す物の規則（四角・丸を包む札の :has(input:focus-visible) など）は書く欄の名前を含まないので見ない", () => {
    const bad: string[] = [];
    let n = 0;
    for (const r of all) {
      for (const one of r.sel.split(",").map((s) => s.trim())) {
        if (!FOCUS.test(one)) continue;
        if (!WRITE_SELECTORS.some((w) => one.includes(w))) continue;
        n += 1;
        for (const [p, v] of decls(r.body)) if (!neutral(p, v)) bad.push(`${r.file}：${one} { ${p}: ${v} }`);
      }
    }
    expect(bad, `書く欄の焦点で色を付けている：\n${bad.join("\n")}`).toEqual([]);
    // 何も見ていないのに緑にしない（k.css の字の欄の輪を 0 にする規則・.k-input の焦点の縁の規則・探す欄の入力の輪を 0 にする規則は残る）
    expect(n, "書く欄の焦点の規則を 1 つも見ていない").toBeGreaterThanOrEqual(3);
  });

  it('K1440-CS-002 components/k/k.css：押す物の輪 .k-root :focus-visible（outline 2px solid var(--k-primary)）は残り、字を打つ欄（input の四角・丸を除く物・textarea・contenteditable）の :focus-visible の輪を 0 にする規則が在る。その規則の選び方は四角（checkbox）・丸（radio）と、字を打たない input の型（color・range・file・hidden・button・submit・reset・image）を :not で外す。.k-input の焦点で輪を 0 にする選び方は選ぶ欄（select）を外す（:not(select) か input・textarea に絞る）。項目名を濃くする .k-field:focus-within の規則が --k-on-surface を読む。焦点の .k-input の縁を --k-line-strong に保つ規則は、選び方のどれもが :not([data-invalid]) と :not([aria-invalid="true"]) を持つ（誤りの赤い縁を焦点とポインタで消さない）', () => {
    const k = all.filter((r) => r.file === "apps/web/components/k/k.css");
    const ring = k.find((r) => r.sel === ".k-root :focus-visible");
    expect(ring?.body.replace(/\s+/g, " ")).toMatch(/outline: 2px solid var\(--k-primary\)/);
    const off = k.filter(
      (r) => /:focus-visible/.test(r.sel) && /\binput\b/.test(r.sel) && /outline:\s*(0|none)/.test(r.body),
    );
    expect(off.length, "字の欄の輪を 0 にする規則が無い").toBeGreaterThan(0);
    for (const r of off) {
      expect(r.sel, "textarea を含まない").toMatch(/textarea/);
      expect(r.sel, "contenteditable を含まない").toMatch(/contenteditable/);
      const sel = r.sel.replace(/\s+/g, "");
      const excludes = /:not\([^)]*checkbox/.test(sel) && /:not\([^)]*radio/.test(sel);
      expect(excludes, `四角・丸の輪まで消す（:not で checkbox と radio を外していない）：${r.sel}`).toBe(true);
      // 字を打たない input の型（色の選び方・つまみ・ファイル・ボタンの型ほか）は押す物：画面の試験の WRITE と同じ型を :not で外す
      for (const t of PRESS_INPUT_TYPES)
        expect(
          new RegExp(`:not\\(\\[type=["']?${t}["']?\\]\\)`).test(sel),
          `字を打たない input（type="${t}"）の輪まで消す（:not([type="${t}"]) が無い）：${r.sel}`,
        ).toBe(true);
    }
    // .k-input の焦点で輪を 0 にする選び方は、選ぶ欄（select.k-input）を外す（選ぶ欄は押す物・キーボードで来たら輪）
    const inputOff = k.filter(
      (r) => /\.k-input/.test(r.sel) && /:focus/.test(r.sel) && /outline:\s*(0|none)/.test(r.body),
    );
    for (const r of inputOff)
      for (const one of topLevel(r.sel).map((x) => x.replace(/\s+/g, "")))
        if (/\.k-input/.test(one) && /:focus/.test(one))
          expect(
            /\.k-input:not\(select\)/.test(one) ||
              /(^|[\s>(,]|\.k-root)(input|textarea)\.k-input/.test(one) ||
              /:is\(input,textarea\)\.k-input/.test(one),
            `選ぶ欄（select.k-input）の輪まで消す（:not(select) か input・textarea に絞っていない）：${one}`,
          ).toBe(true);
    const keep = k.filter((r) => /\.k-input/.test(r.sel) && /:focus/.test(r.sel) && /border-color/.test(r.body));
    expect(keep.length, "焦点の .k-input の縁の規則が無い").toBeGreaterThan(0);
    for (const r of keep)
      for (const one of r.sel.split(",").map((x) => x.replace(/\s+/g, "")))
        expect(
          /:not\(\[data-invalid\]\)/.test(one) && /:not\(\[aria-invalid=["']?true["']?\]\)/.test(one),
          `誤りの縁まで線の色にする：${one}`,
        ).toBe(true);
    const label = k.find((r) => /\.k-field:focus-within/.test(r.sel) && /\.k-label/.test(r.sel));
    expect(label?.body ?? "").toMatch(/color:\s*var\(--k-on-surface\)/);
  });

  it("K1440-CS-003 画面のファイル（apps/web の .tsx・tests と使われていない前の components/ui/field.tsx を除く）に、tailwind の焦点の色（focus:・focus-visible:・focus-within: の outline・border・ring）を書かない", () => {
    const files = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "apps/web/*.tsx"], {
      cwd: ROOT,
      encoding: "utf8",
    })
      .split("\n")
      .filter(
        (f) =>
          f &&
          !f.includes("/tests/") &&
          !f.includes("/test/") &&
          !f.includes("node_modules") &&
          f !== "apps/web/components/ui/field.tsx",
      );
    const bad: string[] = [];
    for (const f of files) {
      const src = readFileSync(join(ROOT, f), "utf8");
      for (const m of src.matchAll(/\bfocus(-visible|-within)?:(outline|border|ring)[\w\-[\]()/.%]*/g))
        bad.push(`${f}：${m[0]}`);
    }
    expect(bad, bad.join("\n")).toEqual([]);
  });

  it("K1440-CS-004 components/ui/field.tsx（前の世代の欄）はどこからも読まれない（読まれ始めたら、焦点の色 focus:outline を消す）", () => {
    let out = "";
    try {
      out = execFileSync(
        "git",
        [
          "grep",
          "-l",
          "-E",
          "components/ui/field[\"']|ui/field[\"']",
          "--",
          "apps/web",
          ":!apps/web/tests",
          ":!apps/web/test",
        ],
        { cwd: ROOT, encoding: "utf8" },
      );
    } catch (e) {
      // git grep は当たりが 0 件のとき 1 で終わる（それ以外の終わり方は投げ直す）
      if ((e as { status?: number }).status !== 1) throw e;
    }
    const hits = out.split("\n").filter(Boolean);
    expect(hits).toEqual([]);
  });
});
