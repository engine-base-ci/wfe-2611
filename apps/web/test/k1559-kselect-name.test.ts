// K-1559「画面の試験 K1427-UI-002 の揺れ（項目の組の優先度の選ぶ欄が 15 秒見つからない）」の直しを止める試験（ブラウザなし）。
// テストの名前の頭の行 ID（K1559-WT-…）は 11_tickets/K-1559.md の表のマスに 1 対 1 で結ぶ。字を読む道具は ./_lib/wait-class.ts。
// テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
//
// 揺れの形（版の PR #133 の全部の CI・回 49263919127 の web (split-71)・成果物 web-part-split-71 の trace と error-context.md）:
//   サーバーが描いた頁では、選ぶ欄の項目名（Base UI の Field.Label）の id は React の useId のサーバーの値（例 base-ui-_R_dhir6lbsnpfiudb_）。
//   選ぶ欄（Trigger・role="combobox"）の aria-labelledby はサーバーでは無く、手当て（hydration）の後に Base UI が項目名の id を
//   書き足す。この回は手当てのときの useId が別の値（例 base-ui-_R_3ccmplav5ubsnjb_）になり、React は手当てで属性を直さないので
//   項目名の id はサーバーの値のまま、欄の aria-labelledby だけが頁に無い id を指した。読み上げの名前が空になり、頁の選ぶ欄の全部
//   （種別・状態・担当者・優先度）が getByRole("combobox", { name }) で見つからなかった（優先度の字「普通」は欄の中に出ていた）。
// 止める決まり:
//   WT-001〜005 共通の選ぶ欄 KSelect（と前の名前の Select）は、項目名が字のとき、欄（Trigger）に aria-label＝項目名を持つ。
//          aria-labelledby の指す id が頁に無いときも、読み上げの名前は aria-label の項目名になる（useId の値に依らない）
//   WT-006 Base UI の選ぶ欄（select・combobox）を直に使うのは components/k/kselect.tsx だけ（ほかの所が同じ穴を持たない）
//   WT-007・009〜011 K1427 の試験の手伝い host が、表が見えた後に 手当ての門・優先度の口 1 回・押せる・読み上げの名前 の印を順に待つ
//   WT-008 host の待ちを照らす道具 checkHost が、待たない形と順の違う形を見落とさない
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement, type ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { KSelect, type KOption, type KSelectProps } from "@/components/k/kselect";
import { Select } from "@/components/k/select";
import { APP_DIRS, ROOT, rel, stripComments, walk } from "./_lib/wait-class";

const SPEC = "apps/web/tests/k/k1427-priority-pick.spec.ts";
const OPTIONS: KOption[] = [
  { value: "high", label: "高", look: { kind: "priority", key: "high", name: "高", tone: "danger", dir: "up" } },
  { value: "mid", label: "普通", look: { kind: "priority", key: "mid", name: "普通", tone: "amber", dir: "flat" } },
];

/** サーバーで描いた字から、選ぶ欄（role="combobox" の button）の aria-label を全部（無ければ null）。字の &amp; などは戻す */
export function comboLabels(html: string): (string | null)[] {
  const tags = html.match(/<button\b[^>]*\brole="combobox"[^>]*>/g) ?? [];
  return tags.map((t) => {
    const m = /\baria-label="([^"]*)"/.exec(t);
    return m
      ? m[1]!
          .replace(/&quot;/g, '"')
          .replace(/&lt;/g, "<")
          .replace(/&gt;/g, ">")
          .replace(/&amp;/g, "&")
      : null;
  });
}

/** KSelect をサーバーで描く。prefix は React の useId の頭（サーバーと手当ての useId が違う回の写し） */
function drawPick(
  prefix: string,
  label: ReactNode,
  extra: Pick<KSelectProps, "required" | "labelHidden"> = {},
): string {
  return renderToString(
    createElement(KSelect, { label, name: "c_priority", options: OPTIONS, value: "mid", ...extra }),
    {
      identifierPrefix: prefix,
    },
  );
}

/** 手伝い host の本体（`async function host(` から行の頭の `}` まで）。無ければ空 */
export function hostBody(text: string): string {
  const start = text.indexOf("async function host(");
  if (start < 0) return "";
  const end = text.indexOf("\n}", start);
  return end < 0 ? "" : text.slice(start, end + 2);
}

/** 試験のファイルの字から、host の待ちの違反を全部出す（空＝緑） */
export function checkHost(text: string): string[] {
  const src = stripComments(text);
  const body = hostBody(src);
  if (body === "") return ["手伝い host が無い"];
  const out: string[] = [];
  if (!/import\s*\{[^}]*\bhydrated\b[^}]*\}\s*from\s*"\.\.\/_lib\/hydrated"/.test(src))
    out.push("hydrated を ../_lib/hydrated から読まない");
  const steps: [string, RegExp][] = [
    ["表を開く", /await openHost\(page, \{ mode: "create" \}\);/],
    ["手当ての門が外れるのを待つ", /await hydrated\(page\);/],
    ["優先度の口が 1 回答えたのを待つ", /await expect\.poll\(\(\) => mk\.count\("list"\)[^)]*\)\.toBe\(1\);/],
    ["選ぶ欄が押せるのを待つ", /\.toBeEnabled\(\);/],
    ["読み上げの名前が「優先度」", /\.toHaveAccessibleName\("優先度"\);/],
  ];
  let at = -1;
  for (const [what, re] of steps) {
    const m = re.exec(body);
    if (!m) out.push(`host に「${what}」が無い`);
    else if (m.index < at) out.push(`host の「${what}」の順が違う`);
    else at = m.index;
  }
  if (!/const box = pairOf\(page, "優先度"\)\.getByRole\("combobox"\);/.test(body))
    out.push("host が優先度の行（pairOf）の中の選ぶ欄を見ない");
  if (/waitForTimeout\(/.test(body)) out.push("host が時間を決めた待ちを使う");
  return out;
}

describe("K-1559 選ぶ欄の読み上げの名前は useId に依らない", () => {
  it("K1559-WT-001 時間：サーバーと手当ての useId が違う回（identifierPrefix を替えて描く）でも、優先度の選ぶ欄は aria-label「優先度」を持ち、値は頭に依らず同じ", () => {
    for (const prefix of ["srv-", "cli-"]) {
      const html = drawPick(prefix, "優先度");
      expect(comboLabels(html), prefix).toEqual(["優先度"]);
      expect(html, "選んだ段の字は欄の中").toContain("普通");
    }
  });
  it("K1559-WT-002 入口：探す欄つき（searchable・Base UI Combobox）の担当者の欄も aria-label「担当者」", () => {
    const html = renderToString(
      createElement(KSelect, {
        label: "担当者",
        name: "c_assignee",
        searchable: true,
        options: [{ value: "me", label: "高本", look: { kind: "plain", name: "高本" } }],
        value: "me",
      }),
      { identifierPrefix: "cli-" },
    );
    expect(comboLabels(html)).toEqual(["担当者"]);
  });
  it("K1559-WT-003 入力：項目名が字でない（要素）ときは aria-label を付けない（[object Object] などの字を名前にしない）", () => {
    const html = drawPick("srv-", createElement("span", null, "優先度"));
    expect(comboLabels(html)).toEqual([null]);
    expect(html).not.toContain("[object Object]");
  });
  it("K1559-WT-004 入力：必須（＊）と項目名を目に見せない形（labelHidden）でも、aria-label は項目名の字だけ「担当者」（＊を足さない）", () => {
    const html = drawPick("srv-", "担当者", { required: true, labelHidden: true });
    expect(comboLabels(html)).toEqual(["担当者"]);
  });
  it("K1559-WT-005 入口：前の名前の選ぶ欄 Select（components/k/select.tsx・作る面の種別）も中の KSelect が aria-label「種別」を持つ", () => {
    const html = renderToString(
      createElement(Select, { label: "種別", name: "kind", options: [{ value: "a", label: "タスク" }], value: "a" }),
      { identifierPrefix: "cli-" },
    );
    expect(comboLabels(html)).toEqual(["種別"]);
  });
  it("K1559-WT-006 守り：画面のコード（apps/web の features・app・components・lib）で Base UI の選ぶ欄（@base-ui/react/select・combobox）を読むのは components/k/kselect.tsx だけ", () => {
    const files = APP_DIRS.flatMap((d) => walk(d, /\.tsx?$/));
    expect(files.length, "画面のコードを読んだ数（0 で緑にしない）").toBeGreaterThan(300);
    const users = files
      .filter((f) => /from\s+"@base-ui\/react\/(select|combobox)"/.test(stripComments(readFileSync(f, "utf8"))))
      .map(rel)
      .sort();
    expect(users).toEqual(["apps/web/components/k/kselect.tsx"]);
  });
});

describe("K-1559 K1427 の試験の手伝い host の待ち", () => {
  const real = (): string[] => checkHost(readFileSync(join(ROOT, SPEC), "utf8"));
  const about = (out: string[], what: string): string[] => out.filter((v) => v.includes(what));
  it("K1559-WT-007 時間：本物の木の k1427-priority-pick.spec.ts の host は、表を開いた後に手当ての門が外れるのを待つ（hydrated を ../_lib/hydrated から読む・時間を決めた待ちが無い）", () => {
    const out = real();
    expect(about(out, "hydrated")).toEqual([]);
    expect(about(out, "表を開く")).toEqual([]);
    expect(about(out, "手当て")).toEqual([]);
    expect(about(out, "時間を決めた待ち")).toEqual([]);
    expect(about(out, "host が無い")).toEqual([]);
  });
  it("K1559-WT-009 時間：本物の host は、手当ての門の後に優先度の口が 1 回答えたのを待つ", () => {
    expect(about(real(), "優先度の口")).toEqual([]);
  });
  it("K1559-WT-010 対象の状態：本物の host は、口の答えの後に優先度の行（pairOf）の中の選ぶ欄が押せるのを待つ", () => {
    const out = real();
    expect(about(out, "押せる")).toEqual([]);
    expect(about(out, "pairOf")).toEqual([]);
  });
  it("K1559-WT-011 失敗：本物の host は、押せるのを待った後に選ぶ欄の読み上げの名前が「優先度」かを確かめる（host の違反が全部で空）", () => {
    expect(about(real(), "読み上げの名前")).toEqual([]);
    expect(real()).toEqual([]);
  });
  it("K1559-WT-008 守り：作りもの（前の host・順が違う host・host が無い字）には違反を出す", () => {
    const before = [
      'import { expectDisabled } from "../_lib/hydrated";',
      "async function host(page: Page, rows: PrioA[] = prioritiesTaka()) {",
      "  await mockFields(page, { masters: { [KIND_A]: [] } });",
      "  const mk = await mockPriorities(page, { rows });",
      '  await openHost(page, { mode: "create" });',
      "  return mk;",
      "}",
    ].join("\n");
    expect(checkHost(before)).toEqual([
      "hydrated を ../_lib/hydrated から読まない",
      "host に「手当ての門が外れるのを待つ」が無い",
      "host に「優先度の口が 1 回答えたのを待つ」が無い",
      "host に「選ぶ欄が押せるのを待つ」が無い",
      "host に「読み上げの名前が「優先度」」が無い",
      "host が優先度の行（pairOf）の中の選ぶ欄を見ない",
    ]);
    const swapped = [
      'import { expectDisabled, hydrated } from "../_lib/hydrated";',
      "async function host(page: Page, rows: PrioA[] = prioritiesTaka()) {",
      '  await openHost(page, { mode: "create" });',
      '  const box = pairOf(page, "優先度").getByRole("combobox");',
      '  await expect(box).toHaveAccessibleName("優先度");',
      "  await hydrated(page);",
      '  await expect.poll(() => mk.count("list")).toBe(1);',
      "  await expect(box).toBeEnabled();",
      "  return mk;",
      "}",
    ].join("\n");
    expect(checkHost(swapped)).toEqual(["host の「読み上げの名前が「優先度」」の順が違う"]);
    expect(checkHost("const x = 1;\n")).toEqual(["手伝い host が無い"]);
  });
});
