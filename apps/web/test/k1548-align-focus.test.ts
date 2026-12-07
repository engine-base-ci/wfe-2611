// K-1548「浮く帯の『寄せ』のメニューをマウスで選んだ直後にキーを押すと、キーが帯の道具に届いて本文の選びが残り、次に打つ字が選んだ字を置き換える」の
// 直しを止める試験（字を読むだけ・ブラウザなし）。
// テストの名前の頭の行 ID（K1548-WT-…）は 11_tickets/K-1548.md の表のマスに 1 対 1 で結ぶ。字を読む道具は ./_lib/wait-class.ts（注釈を落とす・木を歩く）。
// テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
//
// 揺れの形（葉の CI 47722046970 の web (pull-7)・K587-UI-004）:
//   『左寄せ』をマウスで選ぶ（pickAlign）→ その 15 ミリ秒後に pickBlock が Home → 「/」を打つ。部品はマウスで選ぶと焦点を本文へ戻す（K1451-UI-008）が、
//   箱（Base UI）が閉じるときに焦点が一度『寄せ』へ戻り、本文へ戻すのは次の描画の前（doc-bar-live.tsx の AlignTool の requestAnimationFrame）。
//   その間に押した Home は帯の道具の間を動くだけ（moveInBubble）で本文の選び（行の全部）が残り、焦点が本文に戻った後の「/」が「支払期日」を置き換えた。
//   見出しは空になり、次の selectLine で浮く帯が出ず 15 秒で切れた（error-context の部品の出す文書：heading level 3・中身なし）
//   直した後の葉の CI 47801912431 の web (pull-27) では、焦点が本文に在るのを確かめた後の Home でも同じに消えた。元は ProseMirror の戻し：
//   prosemirror-view の DOMObserver.flush は「焦点が来てから 200 ミリ秒の内・本文を押してから 300 ミリ秒の外に選びが文書の頭へ畳まれた」のを
//   焦点のときのブラウザの戻しと見て前の選び（行の全部）を戻す。trace：焦点が戻ったのは 11375〜11390・Home は 11405・本文を最後に押したのは 10836。
//   選んだ後に段の行の終わりを押す（本文を押した時刻が残り、戻しが起きない）と、浮く帯が消える（選びが畳まれた）のを待ってからキーを押す
// 止める決まり:
//   WT-001 K587-UI-004：pickAlign をじかに呼ばず alignByMouse で選び、Esc は closeAlignMenu で閉じる。
//          「/」で見出しにした後に字が残るのを poll で見る。行の期待（textAlign・text-align・aria-checked・字・doc-verdict）は前のまま
//   WT-002 alignByMouse：選ぶ・メニューが消える・2 つ描画を送る・焦点が本文・段の行の終わりを押す・浮く帯が消える の順
//   WT-003 closeAlignMenu：Esc・メニューが消える・段落を押す・焦点が本文 の順
//   WT-004 selectLine：焦点が本文に在るのを待ってから Home・Shift+End
//   WT-005 apps/web/tests の .ts の全部：pickAlign( の呼びの後、同じ塊の中でキーを押す前（keyboard. か、キーを押す手伝いの関数の呼びの前）に
//          焦点が本文に戻ったのを確かめる toBeFocused( が在る
// 限り：キーを押す手伝いの関数は、同じファイルと doc-tools-kit.ts の中で本体に keyboard. を持つ関数だけを数える（別のファイルの手伝いは見ない）。
//   塊の終わりは行の頭の「}」（test( と関数の終わり）
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ROOT, TESTS, rel, stripComments, walk } from "./_lib/wait-class";

const read = (p: string): string => readFileSync(join(ROOT, p), "utf8");
const SPEC = "apps/web/tests/k/k587-doc-editor-format.spec.ts";
const KIT = "apps/web/tests/k/doc-tools-kit.ts";
const NAME = "[A-Za-z_$][\\w$]*";

/** test("<ID> …") の本体（次の行の頭の test( の前まで）。見つからなければ空 */
export function bodyOf(text: string, id: string): string {
  const start = text.indexOf(`test("${id} `);
  if (start < 0) return "";
  const next = text.indexOf("\ntest(", start + 1);
  return text.slice(start, next < 0 ? text.length : next);
}

/** 関数 name の宣言から行の頭の「}」まで（関数の本体）。見つからなければ空 */
export function fnOf(text: string, name: string): string {
  const start = text.search(new RegExp(`(?:async )?function ${name}\\(`));
  if (start < 0) return "";
  const end = text.indexOf("\n}", start);
  return text.slice(start, end < 0 ? text.length : end + 2);
}

/** 本体に keyboard. を持つ関数の名前（キーを押す手伝い）。注釈は落としてから読む */
export function keyHelpers(...texts: string[]): string[] {
  const out = new Set<string>();
  for (const t of texts) {
    const code = stripComments(t);
    for (const m of code.matchAll(new RegExp(`(?:async )?function (${NAME})\\(`, "g"))) {
      const end = code.indexOf("\n}", m.index!);
      if (/\bkeyboard\./.test(code.slice(m.index!, end < 0 ? code.length : end))) out.add(m[1]!);
    }
  }
  return [...out].sort();
}

/** pickAlign( の呼びの後、同じ塊の中でキーを押す前に toBeFocused( が無い所の行（1 から）。
 *  呼びの後ろの窓は、次のキー（keyboard. か helpers の呼び）・行の頭の「}」のうち先に来る物まで。窓に toBeFocused( が無ければ数える
 *  （キーを押さずに塊が終わっても数える：マウスで選んだ後は焦点が本文に戻ったのを確かめる・K1451-UI-008 の決まり）。
 *  pickAlign の宣言（function pickAlign(）と注釈の中は数えない */
export function pickWithoutFocus(text: string, helpers: readonly string[] = []): number[] {
  const code = stripComments(text);
  const keys = new RegExp(
    helpers.length > 0 ? `\\bkeyboard\\.|(?<![\\w$.])(?:${helpers.join("|")})\\(` : "\\bkeyboard\\.",
    "g",
  );
  const lines: number[] = [];
  for (const m of code.matchAll(/(?<![\w$.])pickAlign\(/g)) {
    if (/function\s+$/.test(code.slice(Math.max(0, m.index! - 20), m.index!))) continue;
    const from = m.index! + m[0].length;
    keys.lastIndex = from;
    const k = keys.exec(code);
    const blockEnd = code.indexOf("\n}", from);
    const ends = [k?.index ?? -1, blockEnd].filter((i) => i >= 0);
    const to = ends.length > 0 ? Math.min(...ends) : code.length;
    if (!code.slice(from, to).includes("toBeFocused(")) lines.push(code.slice(0, m.index!).split("\n").length);
  }
  return lines;
}

/** WT-001 の決まり（K587-UI-004 と手伝い 3 つ）。違反の文の並び（空なら緑） */
export function checkAlign(spec: string): string[] {
  const bad: string[] = [];
  const code = stripComments(spec);
  const body = bodyOf(code, "K587-UI-004");
  const alignBy = fnOf(code, "alignByMouse");
  const close = fnOf(code, "closeAlignMenu");
  const select = fnOf(code, "selectLine");
  if (!body) return ["K587-UI-004 の本体が読めない"];
  if (!alignBy) bad.push("手伝い alignByMouse が無い");
  if (!close) bad.push("手伝い closeAlignMenu が無い");
  if (!select) bad.push("手伝い selectLine が無い");
  if (bad.length > 0) return bad;
  if (/(?<![\w$.])pickAlign\(/.test(body)) bad.push("K587-UI-004 が pickAlign をじかに呼ぶ（alignByMouse で選ぶ）");
  const picks = [...body.matchAll(/await alignByMouse\(page, "([^"]+)"\)|await alignByMouse\(page, name\)/g)];
  if (picks.length !== 3)
    bad.push(`K587-UI-004 の alignByMouse の呼びが ${picks.length} か所（ループの 1・左寄せ・見出しの中央の 3）`);
  if (/keyboard\.press\("Escape"\)/.test(body)) bad.push("K587-UI-004 が Esc をじかに押す（closeAlignMenu で閉じる）");
  if (!/await closeAlignMenu\(page\);/.test(body)) bad.push("K587-UI-004 が closeAlignMenu で閉じていない");
  const ib = body.indexOf('await pickBlock(page, "見出し 2");');
  const it2 = body.search(/await expect\s*\.poll\(\(\) => outText\(page\)[^)]*\)\s*\.toBe\("支払期日"\);/);
  const ia = body.indexOf('await alignByMouse(page, "中央");');
  if (ib < 0 || it2 < 0 || ia < 0 || !(ib < it2 && it2 < ia))
    bad.push("「/」で見出しにした後、中央に寄せる前に字「支払期日」が残るのを poll で見ていない");
  const order = (fn: string, parts: RegExp[], what: string) => {
    const at = parts.map((p) => fn.search(p));
    if (at.some((i) => i < 0) || at.some((i, n) => n > 0 && i <= at[n - 1]!)) bad.push(what);
  };
  order(
    alignBy,
    [
      /await pickAlign\(page, name\);/,
      /await expect\(alignMenu\(page\)[^;]*\)\.toHaveCount\(0\);/,
      /requestAnimationFrame\(\(\) => requestAnimationFrame\(/,
      /await expect\(body\(page\)[^;]*\)\.toBeFocused\(\);/,
      /await block\.click\(\{ position: \{ x: [^;]*width[^;]*\}\);/,
      /await expect\(bar\(page\)[^;]*\)\.toBeHidden\(\);/,
    ],
    "alignByMouse が 選ぶ・メニューが消える・2 つ描画を送る・焦点が本文・段の行の終わりを押す・浮く帯が消える の順でない",
  );
  order(
    close,
    [
      /await page\.keyboard\.press\("Escape"\);/,
      /await expect\(alignMenu\(page\)[^;]*\)\.toHaveCount\(0\);/,
      /await body\(page\)\.locator\("p"\)\.first\(\)\.click\(\);/,
      /await expect\(body\(page\)[^;]*\)\.toBeFocused\(\);/,
    ],
    "closeAlignMenu が Esc・メニューが消える・段落を押す・焦点が本文 の順でない",
  );
  order(
    select,
    [
      /await expect\(body\(page\)[^;]*\)\.toBeFocused\(\);/,
      /keyboard\.press\("Home"\)/,
      /keyboard\.press\("Shift\+End"\)/,
    ],
    "selectLine が 焦点が本文・Home・Shift+End の順でない",
  );
  return bad;
}

/** 前の K587-UI-004 の形（葉の CI 47722046970 で揺れた形・手伝いは前のまま） */
const BEFORE = `async function selectLine(page: Page) {
  await page.keyboard.press("Home");
  await page.keyboard.press("Shift+End");
  await expect(bar(page)).toBeVisible();
}
test("K587-UI-004 寄せ", async ({ page }) => {
  await typeFresh(page, "支払期日");
  for (const [name, value] of ALIGNS) {
    await selectLine(page);
    await pickAlign(page, name);
    await expect.poll(async () => align(await outDoc(page)), name).toBe(value);
    await selectLine(page);
    await tool(page, "寄せ").click();
    await page.keyboard.press("Escape");
  }
  await selectLine(page);
  await pickAlign(page, "左寄せ");
  await expect.poll(async () => left(await outDoc(page))).toBe(true);
  await pickBlock(page, "見出し 2");
  await selectLine(page);
  await pickAlign(page, "中央");
  expect(await outText(page)).toBe("支払期日");
});
`;

describe("K-1548 『寄せ』をマウスで選んだ後は焦点が本文に戻ってからキーを押す（字を読む）", () => {
  it("K1548-WT-001 本物の木の K587-UI-004：pickAlign をじかに呼ばず alignByMouse で 3 か所選び、Esc は closeAlignMenu で閉じる。「/」で見出しにした後に字「支払期日」が残るのを poll で見る。行の期待（textAlign・text-align・aria-checked・字・doc-verdict）は前のまま", () => {
    const spec = read(SPEC);
    const bad = checkAlign(spec);
    expect(bad.filter((m) => !/^(?:alignByMouse|closeAlignMenu|selectLine) が /.test(m))).toEqual([]);
    const body = bodyOf(stripComments(spec), "K587-UI-004");
    for (const v of ["center", "right", "justify"]) expect(body).toContain(`"${v}"`);
    expect(body).toContain('.toHaveAttribute("aria-checked", "true")');
    expect(body).toContain("getComputedStyle(e).textAlign");
    expect(body).toMatch(/\[undefined, "left"\]\.includes\(/);
    expect(body).toContain('n.type === "heading")[0]?.attrs?.["textAlign"])');
    expect(body).toContain('expect(await outText(page)).toBe("支払期日");');
    expect(body).toContain('await expect(page.getByTestId("doc-verdict")).toHaveText("ok");');
  });

  it("K1548-WT-002 本物の木の手伝い alignByMouse：pickAlign で選ぶ・メニューが消える（toHaveCount(0)）・requestAnimationFrame を 2 つ送る・焦点が本文（toBeFocused）・段の行の終わりを押す（click の position の x が幅から）・浮く帯が消える（toBeHidden）の順", () => {
    expect(
      checkAlign(read(SPEC)).filter((m) => m.startsWith("alignByMouse") || m.includes("alignByMouse が無い")),
    ).toEqual([]);
  });

  it("K1548-WT-003 本物の木の手伝い closeAlignMenu：Esc・メニューが消える（toHaveCount(0)）・本文の段落を押す・焦点が本文（toBeFocused）の順", () => {
    expect(
      checkAlign(read(SPEC)).filter((m) => m.startsWith("closeAlignMenu") || m.includes("closeAlignMenu が無い")),
    ).toEqual([]);
  });

  it("K1548-WT-004 本物の木の手伝い selectLine：焦点が本文（toBeFocused）を待ってから Home・Shift+End", () => {
    expect(checkAlign(read(SPEC)).filter((m) => m.startsWith("selectLine") || m.includes("selectLine が無い"))).toEqual(
      [],
    );
  });

  it("K1548-WT-005 本物の木：apps/web/tests の .ts の全部（300 本以上）で、pickAlign( の呼びの後に、同じ塊の中でキーを押す前に toBeFocused( が無い所が 0", () => {
    const files = walk(TESTS, /\.ts$/);
    expect(files.length, "読んだ .ts の数").toBeGreaterThanOrEqual(300);
    const kit = read(KIT);
    const bad: string[] = [];
    let calls = 0;
    for (const f of files) {
      const text = readFileSync(f, "utf8");
      calls += [...stripComments(text).matchAll(/(?<![\w$.])pickAlign\(/g)].length;
      for (const line of pickWithoutFocus(text, keyHelpers(text, kit))) bad.push(`${rel(f)}:${line}`);
    }
    expect(calls, "pickAlign( の数（宣言を含む）").toBeGreaterThanOrEqual(3);
    expect(bad).toEqual([]);
  });

  it("K1548-WT-006 作りもの：前の K587-UI-004 の形は pickAlign の 3 か所（行 10・17・21）を数え、checkAlign は「pickAlign をじかに呼ぶ」ほかを出し、本物の木から段の行の終わりの押しを抜いた形（47801912431 で揺れた形）は alignByMouse の順の赤を出す。緑の形（選んだ後に toBeFocused・キーを押さずに toBeFocused で終わる・宣言・注釈の中）は数えない。手伝いの keyboard. は keyHelpers が拾う", () => {
    const helpers = keyHelpers(
      BEFORE,
      'export async function pickBlock(page: Page) {\n  await page.keyboard.type("/");\n}\n',
    );
    expect(helpers).toEqual(["pickBlock", "selectLine"]);
    expect(pickWithoutFocus(BEFORE, helpers)).toEqual([10, 17, 21]);
    const red = checkAlign(BEFORE);
    expect(red).toContain("手伝い alignByMouse が無い");
    expect(
      checkAlign(
        BEFORE.replace(
          "async function selectLine",
          "async function alignByMouse(page: Page, name: string) {\n}\nasync function closeAlignMenu(page: Page) {\n}\nasync function selectLine",
        ),
      ),
    ).toContain("K587-UI-004 が pickAlign をじかに呼ぶ（alignByMouse で選ぶ）");
    expect(checkAlign("")).toEqual(["K587-UI-004 の本体が読めない"]);
    // 47801912431 で揺れた形：焦点が本文を確かめて終わり、段を押さない alignByMouse は赤
    const spec = read(SPEC);
    const noClick = spec.replace(/\n {2}await block\.click\([^\n]*\);/, "");
    expect(noClick).not.toBe(spec);
    expect(checkAlign(noClick)).toContain(
      "alignByMouse が 選ぶ・メニューが消える・2 つ描画を送る・焦点が本文・段の行の終わりを押す・浮く帯が消える の順でない",
    );

    const green = `test("K1451-UI-008 寄せ", async ({ page }) => {
  await pickAlign(page, "中央");
  await expect.poll(async () => align(await outDoc(page))).toBe("center");
  await expect(body(page)).toBeFocused();
});
async function alignByMouse(page: Page, name: Align) {
  await pickAlign(page, name);
  await expect(alignMenu(page)).toHaveCount(0);
  await expect(body(page)).toBeFocused();
}
test("キーの前に焦点", async ({ page }) => {
  await pickAlign(page, "右寄せ");
  await expect(body(page)).toBeFocused();
  await page.keyboard.press("Home");
});
export async function pickAlign(page: Page, name: Align) {
  await bubbleTool(page, "寄せ").click();
}
// await pickAlign(page, "中央"); の後に Home を押さない
`;
    expect(pickWithoutFocus(green, ["selectLine"])).toEqual([]);
    const late = `test("焦点の前にキー", async ({ page }) => {
  await pickAlign(page, "右寄せ");
  await page.keyboard.press("Home");
  await expect(body(page)).toBeFocused();
});
test("焦点を確かめずに終わる", async ({ page }) => {
  await pickAlign(page, "両端");
});
`;
    expect(pickWithoutFocus(late)).toEqual([2, 7]);
  });
});
