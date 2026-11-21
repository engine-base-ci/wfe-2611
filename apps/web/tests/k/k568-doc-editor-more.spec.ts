// K-568「本文の道具の残り：文字の色・表・Markdown を貼ると変換・画像のボタン（押せない形）」の試験（実 Chrome・実装より先に積む）。
//   的：開発用の置き場 /dev/mock/f4v2-editor/f4v2-editor-more（K-567 の頁と同じ作りで、K-568 が持つ状態。?doc=empty|plain|full・?mode=edit|read）。
//     頁の出し物は K-567 と同じ（data-testid の doc-json・doc-text・doc-verdict・doc-read）。貼り付けで文を変えない知らせは role="status"。
//   見ること：色が付く・外れる・表の足し引きがキーボードでも効く・Markdown と見分けた貼り付けだけが変換される・危ない Markdown が落ちる・
//     画像のボタンは押せない・幅 375／768／1440 のはみ出し 0。
//   画面に出す字と並びは下絵が正。下絵に無い小さな物（色の名前・表の道具・貼れなかった知らせ）の字は K-568 の「画面の文」の勧めのとおり。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Page } from "@playwright/test";
import type { FidelityPair } from "../../../../scripts/ci/fidelity_compare.mjs";
import { matchMock } from "./stage2-match";

type Node = { type: string; attrs?: Record<string, unknown>; content?: Node[]; text?: string; marks?: { type: string; attrs?: Record<string, unknown> }[] };
const BASE = "/dev/mock/f4v2-editor/f4v2-editor-more";
const WIDTHS = [375, 768, 1440] as const;
const NOTICE = "貼る文が大きすぎるか入れ子が深すぎるため、貼れませんでした";

async function open(page: Page, doc: string, width = 1440, mode: "edit" | "read" = "edit") {
  await page.route(/127\.0\.0\.1:38617/, (route) => route.fulfill({ status: 404, body: "" }));
  await page.route(/\/api\//, (route) => route.fulfill({ status: 599, body: "部品は口を呼ばない" }));
  await page.setViewportSize({ width, height: width === 375 ? 812 : 900 });
  const res = await page.goto(`${BASE}?doc=${doc}&mode=${mode}`);
  expect(res?.status(), "頁を開けない").toBe(200);
  await expect(page.locator('[data-mock="f4v2-editor-more"]')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

const body = (page: Page) => page.getByRole("textbox", { name: "本文", exact: true });
const tool = (page: Page, name: string) => page.getByRole("toolbar", { name: "本文の道具", exact: true }).getByRole("button", { name, exact: true });
const tableBar = (page: Page) => page.getByRole("toolbar", { name: "表の道具", exact: true });
const tbtn = (page: Page, name: string) => tableBar(page).getByRole("button", { name, exact: true });
const outDoc = async (page: Page): Promise<Node> => JSON.parse(await page.getByTestId("doc-json").innerText()) as Node;
const outText = (page: Page) => page.getByTestId("doc-text").innerText();
function walk(n: Node, f: (n: Node) => void): void {
  f(n);
  (n.content ?? []).forEach((c) => walk(c, f));
}
const find = (n: Node, pred: (n: Node) => boolean): Node[] => {
  const r: Node[] = [];
  walk(n, (x) => pred(x) && r.push(x));
  return r;
};
const colorOf = (n: Node, text: string): unknown =>
  find(n, (x) => x.type === "text" && x.text === text)[0]?.marks?.find((m) => m.type === "color")?.attrs?.["color"];
const rows = (n: Node) => find(n, (x) => x.type === "tableRow");
const cols = (n: Node) => find(n, (x) => x.type === "tableRow")[0]?.content?.length ?? 0;

async function typeFresh(page: Page, text: string) {
  await body(page).click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("Backspace");
  await page.keyboard.type(text);
}
const selectAll = async (page: Page) => {
  await body(page).click();
  await page.keyboard.press("ControlOrMeta+a");
};
async function paste(page: Page, data: Record<string, string>) {
  await page.evaluate((d) => {
    const el = document.querySelector('[role="textbox"][aria-label="本文"]');
    if (!el) throw new Error("本文が無い");
    const dt = new DataTransfer();
    for (const [type, value] of Object.entries(d)) dt.setData(type, value);
    el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
  }, data);
}
const overflowX = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
async function insertTable(page: Page) {
  await typeFresh(page, "");
  await tool(page, "表").click();
  await expect.poll(async () => rows(await outDoc(page)).length).toBeGreaterThan(0);
}

test("K568-UI-001 文字の色：字を選んで『文字の色』を開き、赤・青緑・黄を選ぶと、その字だけに color（red・teal・amber）が付く。付いた字の色は色なしの字と違う", async ({ page }) => {
  await open(page, "empty");
  for (const [label, key] of [["赤", "red"], ["青緑", "teal"], ["黄", "amber"]] as const) {
    await typeFresh(page, "期日");
    await selectAll(page);
    await tool(page, "文字の色").click();
    await page.getByRole("menu", { name: "文字の色", exact: true }).getByRole("menuitem", { name: label, exact: true }).click();
    await expect.poll(async () => colorOf(await outDoc(page), "期日")).toBe(key);
  }
  await typeFresh(page, "ふつう");
  const plain = await body(page).getByText("ふつう", { exact: true }).evaluate((e) => getComputedStyle(e).color);
  await selectAll(page);
  await tool(page, "文字の色").click();
  await page.getByRole("menuitem", { name: "赤", exact: true }).click();
  await expect.poll(async () => body(page).locator('[data-c="red"]').evaluate((e) => getComputedStyle(e).color)).not.toBe(plain);
  await expect(page.getByTestId("doc-verdict")).toHaveText("ok");
});

test("K568-UI-002 色を外す：色の付いた字を選んで『色を外す』を選ぶと color が消え、字は残る。選んでいない字の色は変わらない", async ({ page }) => {
  await open(page, "empty");
  await typeFresh(page, "前後");
  await page.keyboard.press("Home");
  await page.keyboard.press("Shift+ArrowRight");
  await tool(page, "文字の色").click();
  await page.getByRole("menuitem", { name: "赤", exact: true }).click();
  await expect.poll(async () => colorOf(await outDoc(page), "前")).toBe("red");
  expect(colorOf(await outDoc(page), "後")).toBeUndefined();
  await page.keyboard.press("Home");
  await page.keyboard.press("Shift+ArrowRight");
  await tool(page, "文字の色").click();
  await page.getByRole("menuitem", { name: "色を外す", exact: true }).click();
  await expect.poll(async () => colorOf(await outDoc(page), "前")).toBeUndefined();
  expect(await outText(page)).toBe("前後");
});

test("K568-UI-003 色の小窓のキーボード：『文字の色』を Enter で開き、↓ で選びを移し、Enter で付き、Esc で閉じて『文字の色』に戻る。名前は『文字の色』のメニュー", async ({ page }) => {
  await open(page, "empty");
  await typeFresh(page, "確認");
  await selectAll(page);
  await tool(page, "文字の色").focus();
  await page.keyboard.press("Enter");
  const menu = page.getByRole("menu", { name: "文字の色", exact: true });
  await expect(menu).toBeVisible();
  await expect(menu.getByRole("menuitem")).toHaveText(["赤", "青緑", "黄", "色を外す"]);
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect.poll(async () => colorOf(await outDoc(page), "確認")).toBe("teal");
  await tool(page, "文字の色").focus();
  await page.keyboard.press("Enter");
  await expect(menu).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(tool(page, "文字の色")).toBeFocused();
});

test("K568-UI-004 表を入れる：『表』を押すと、見出し行 1 つ＋本文の行 2 つ・3 列の表が入り、1 行目は tableHeader・ほかは tableCell で、validateDoc を通る。見出しの字は太く出る", async ({ page }) => {
  await open(page, "empty");
  await insertTable(page);
  const d = await outDoc(page);
  expect(rows(d).length).toBe(3);
  expect(cols(d)).toBe(3);
  expect(rows(d)[0]!.content!.every((c) => c.type === "tableHeader")).toBe(true);
  expect(rows(d)[1]!.content!.every((c) => c.type === "tableCell")).toBe(true);
  await expect(page.getByTestId("doc-verdict")).toHaveText("ok");
  const w = await body(page).locator("th").first().evaluate((e) => Number(getComputedStyle(e).fontWeight));
  expect(w).toBeGreaterThanOrEqual(500);
});

test("K568-UI-005 表のセルに打つ：セルに字を打てて、素の文字は「 | 」でつなぐ行。Tab で次のセル・Shift+Tab で前のセルへ移り、最後のセルで Tab を押すと行が 1 つ増える", async ({ page }) => {
  await open(page, "empty");
  await insertTable(page);
  await page.keyboard.type("項目");
  await page.keyboard.press("Tab");
  await page.keyboard.type("数量");
  await page.keyboard.press("Tab");
  await page.keyboard.type("単価");
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.type("!");
  await expect.poll(() => outText(page)).toBe("項目 | 数量! | 単価");
  const before = rows(await outDoc(page)).length;
  await body(page).locator("td").last().click();
  await page.keyboard.press("Tab");
  await expect.poll(async () => rows(await outDoc(page)).length).toBe(before + 1);
});

test("K568-UI-006 行を足す・消す：表の中にいるとき『表の道具』の『行を足す』で行が 1 つ増え、『行を消す』で今の行が消える。見出し行を消そうとすると消えない（押せない）", async ({ page }) => {
  await open(page, "empty");
  await insertTable(page);
  const n0 = rows(await outDoc(page)).length;
  await body(page).locator("td").first().click();
  await tbtn(page, "行を足す").click();
  await expect.poll(async () => rows(await outDoc(page)).length).toBe(n0 + 1);
  await tbtn(page, "行を消す").click();
  await expect.poll(async () => rows(await outDoc(page)).length).toBe(n0);
  await body(page).locator("th").first().click();
  await expect(tbtn(page, "行を消す")).toBeDisabled();
  expect(rows(await outDoc(page)).length).toBe(n0);
});

test("K568-UI-007 列を足す・消す：『列を足す』で全部の行に列が 1 つ増え、『列を消す』で今の列が消える。列が 1 つだけのとき『列を消す』は押せない", async ({ page }) => {
  await open(page, "empty");
  await insertTable(page);
  await body(page).locator("td").first().click();
  await tbtn(page, "列を足す").click();
  await expect.poll(async () => cols(await outDoc(page))).toBe(4);
  expect(rows(await outDoc(page)).every((r) => r.content!.length === 4)).toBe(true);
  for (let i = 0; i < 3; i++) {
    await tbtn(page, "列を消す").click();
    await expect.poll(async () => cols(await outDoc(page))).toBe(3 - i);
  }
  await expect(tbtn(page, "列を消す")).toBeDisabled();
  await expect(page.getByTestId("doc-verdict")).toHaveText("ok");
});

test("K568-UI-008 表を消す：『表を消す』で表ごと消え、前後の段落は残る。Ctrl／⌘+Z で表が戻る", async ({ page }) => {
  await open(page, "empty");
  await typeFresh(page, "前");
  await page.keyboard.press("Enter");
  await tool(page, "表").click();
  await expect.poll(async () => find(await outDoc(page), (n) => n.type === "table").length).toBe(1);
  await tbtn(page, "表を消す").click();
  await expect.poll(async () => find(await outDoc(page), (n) => n.type === "table").length).toBe(0);
  expect(await outText(page)).toBe("前");
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(async () => find(await outDoc(page), (n) => n.type === "table").length).toBe(1);
});

test("K568-UI-009 表の道具は表の中にいるときだけ出て、『表の道具』の名前で『行を足す』『行を消す』『列を足す』『列を消す』『表を消す』の 5 つのボタンを持つ（読み上げ・キーボードで届く）", async ({ page }) => {
  await open(page, "empty");
  await typeFresh(page, "表の外");
  await expect(tableBar(page)).toHaveCount(0);
  await page.keyboard.press("Enter");
  await tool(page, "表").click();
  await expect(tableBar(page)).toBeVisible();
  const names = await tableBar(page).getByRole("button").evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
  expect(names).toEqual(["行を足す", "行を消す", "列を足す", "列を消す", "表を消す"]);
  await tbtn(page, "行を足す").focus();
  await expect(tbtn(page, "行を足す")).toBeFocused();
});

test("K568-UI-010 画像のボタンは押せない形：『画像』は薄く、押せず（disabled）、title と説明に『まだ使えません』。押しても文書は変わらず、ファイルの選びも出ない。画像の置き場を持つ文書は読み込める", async ({ page }) => {
  await open(page, "full");
  const btn = tool(page, "画像");
  await expect(btn).toBeVisible();
  await expect(btn).toBeDisabled();
  await expect(btn).toHaveAttribute("title", "まだ使えません");
  const before = JSON.stringify(await outDoc(page));
  let chooser = false;
  page.on("filechooser", () => (chooser = true));
  await btn.click({ force: true });
  expect(JSON.stringify(await outDoc(page))).toBe(before);
  expect(chooser).toBe(false);
  await expect(body(page).getByRole("img", { name: "先月の請求書の見本.png", exact: true })).toBeVisible();
});

test("K568-UI-011 Markdown を貼る：# 見出し・- 箇条書き・- [ ] チェック・表・**太字**・コード・> 引用・[字](https://…) を貼ると、見たままの見出し・箇条書き・チェックの箱・表・太字・コードの段・引用・リンクに変わり、記号の字は残らない", async ({ page }) => {
  await open(page, "empty");
  await body(page).click();
  await paste(page, {
    "text/plain":
      "# 目的\n\n- 明細を集める\n- [ ] 控える\n- [x] 送った\n\n| 項目 | 数量 |\n| --- | --- |\n| 保守 | 1 |\n\n**期日**は 12/15 [資料](https://example.com/a)\n\n> 先月と同じ書式で\n\n```\na = 1\n```",
  });
  await expect.poll(async () => find(await outDoc(page), (n) => n.type === "table").length).toBe(1);
  const d = await outDoc(page);
  expect(find(d, (n) => n.type === "heading" && n.attrs?.["level"] === 2).length).toBe(1);
  expect(find(d, (n) => n.type === "taskItem").map((n) => n.attrs?.["checked"])).toEqual([false, true]);
  expect(find(d, (n) => n.type === "blockquote").length).toBe(1);
  expect(find(d, (n) => n.type === "codeBlock").length).toBe(1);
  expect(find(d, (n) => n.type === "text" && !!n.marks?.some((m) => m.type === "bold") && n.text === "期日").length).toBe(1);
  expect(find(d, (n) => !!n.marks?.some((m) => m.type === "link" && m.attrs?.["href"] === "https://example.com/a")).length).toBe(1);
  expect(await outText(page)).not.toMatch(/[#*`>]|\| --- \|/);
  await expect(page.getByTestId("doc-verdict")).toHaveText("ok");
});

test("K568-UI-012 Markdown らしくない普通の文は変換しない：「a * b = c」や「価格は 100 円 - 税込」を貼っても記号は字のまま残り、行ごとの段落になる。表や太字にならない", async ({ page }) => {
  await open(page, "empty");
  await body(page).click();
  await paste(page, { "text/plain": "a * b = c\n価格は 100 円 - 税込\nメールは a_b@example.com まで" });
  await expect.poll(() => outText(page)).toBe("a * b = c\n価格は 100 円 - 税込\nメールは a_b@example.com まで");
  const d = await outDoc(page);
  expect(find(d, (n) => n.type === "paragraph").length).toBe(3);
  expect(find(d, (n) => !!n.marks?.length).length).toBe(0);
});

test("K568-UI-013 text/html を持つ貼り付け（Web ページなどから）は Markdown と読まない：html の中の「**a**」は記号のまま残り、太字にならない。html が無く text/plain だけのときだけ Markdown と見る", async ({ page }) => {
  await open(page, "empty");
  await body(page).click();
  await paste(page, { "text/html": "<p>**a** と # b</p>", "text/plain": "**a** と # b" });
  await expect.poll(() => outText(page)).toBe("**a** と # b");
  expect(find(await outDoc(page), (n) => !!n.marks?.length).length).toBe(0);
  await typeFresh(page, "");
  await paste(page, { "text/plain": "**a** と b" });
  await expect.poll(async () => find(await outDoc(page), (n) => n.type === "text" && n.text === "a" && !!n.marks?.some((m) => m.type === "bold")).length).toBe(1);
});

test("K568-UI-014 貼り付けは 1 回で戻せる：Markdown を貼って Ctrl／⌘+Z を 1 回押すと、貼る前の文書に戻る（変換前の記号の字にもならない）", async ({ page }) => {
  await open(page, "plain");
  const before = JSON.stringify(await outDoc(page));
  await body(page).click();
  await page.keyboard.press("ControlOrMeta+End");
  await paste(page, { "text/plain": "# 見出し\n\n- 一つ目\n- 二つ目" });
  await expect.poll(async () => find(await outDoc(page), (n) => n.type === "heading").length).toBe(1);
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(async () => JSON.stringify(await outDoc(page))).toBe(before);
});

test("K568-UI-015 危ない Markdown：[字](javascript:…) と生の <script>・<img onerror> を貼っても実行されず、リンクにもならず、文書に script の節も入らない（字として残る）", async ({ page }) => {
  await open(page, "empty");
  await body(page).click();
  await paste(page, { "text/plain": '# 注意\n\n[悪い](javascript:window.__pwned=1) <script>window.__pwned=2</script> <img src=x onerror="window.__pwned=3">' });
  await expect.poll(async () => find(await outDoc(page), (n) => n.type === "heading").length).toBe(1);
  const d = await outDoc(page);
  expect(find(d, (n) => !!n.marks?.some((m) => m.type === "link")).length).toBe(0);
  expect(JSON.stringify(d)).not.toMatch(/"href"|javascript:/);
  expect(await page.evaluate(() => (window as unknown as { __pwned?: number }).__pwned)).toBeUndefined();
  await expect(body(page).locator("script, img")).toHaveCount(0);
  await expect(page.getByTestId("doc-verdict")).toHaveText("ok");
});

test("K568-UI-016 上限を超える貼り付け：入れ子が深すぎる Markdown と 1 MB を超える Markdown は、貼らずに『貼る文が大きすぎるか入れ子が深すぎるため、貼れませんでした』と知らせ、書いてある文書は変わらない", async ({ page }) => {
  await open(page, "plain");
  const before = JSON.stringify(await outDoc(page));
  await body(page).click();
  const deep = Array.from({ length: 30 }, (_, i) => `${"  ".repeat(i)}- 段 ${i}`).join("\n");
  await paste(page, { "text/plain": deep });
  await expect(page.getByRole("status")).toHaveText(NOTICE);
  expect(JSON.stringify(await outDoc(page))).toBe(before);
  const big = Array.from({ length: 40_000 }, (_, i) => `- 項目 ${i} ${"あ".repeat(30)}`).join("\n");
  await paste(page, { "text/plain": big });
  await expect(page.getByRole("status")).toHaveText(NOTICE);
  expect(JSON.stringify(await outDoc(page))).toBe(before);
  await expect(page.getByTestId("doc-verdict")).toHaveText("ok");
});

test("K568-UI-017 幅 375・768・1440：広い表（列 8）を貼っても頁の横のはみ出しは 0 で、表は本文の中でだけ横に流れる。表の道具・色の小窓も画面の外にはみ出さない", async ({ page }) => {
  const head = Array.from({ length: 8 }, (_, i) => `列の見出し ${i + 1}`);
  const md = `| ${head.join(" | ")} |\n| ${head.map(() => "---").join(" | ")} |\n| ${head.map(() => "とても長いセルの中身です").join(" | ")} |`;
  for (const w of WIDTHS) {
    await open(page, "empty", w);
    await body(page).click();
    await paste(page, { "text/plain": md });
    await expect.poll(async () => find(await outDoc(page), (n) => n.type === "table").length).toBe(1);
    expect(await overflowX(page), `幅 ${w}`).toBe(0);
    await body(page).locator("td").first().click();
    const bar = await tableBar(page).boundingBox();
    expect(bar!.x + bar!.width, `幅 ${w} の表の道具`).toBeLessThanOrEqual(w);
    await tool(page, "文字の色").click();
    const menu = await page.getByRole("menu", { name: "文字の色", exact: true }).boundingBox();
    expect(menu!.x).toBeGreaterThanOrEqual(0);
    expect(menu!.x + menu!.width, `幅 ${w} の色の小窓`).toBeLessThanOrEqual(w);
    await page.keyboard.press("Escape");
  }
});

// ---- 下絵 v2 に足された 4 つの状態（画像は押せない形・文字の色のメニュー・表の道具・Markdown を貼れなかった知らせ）との突き合わせ
const BAR_PAIRS: FidelityPair[] = [
  { name: "image", role: "image", canvas: ".k-f4d-bar button[aria-label=\"画像\"], .k-f4d-bar button[title=\"まだ使えません\"]", app: ".k-f4d-bar button[aria-label=\"画像\"], .k-f4d-bar button[title=\"まだ使えません\"]", props: ["width", "height", "opacity"] },
];
const COLOR_PAIRS: FidelityPair[] = [
  { name: "menu", role: "menu", canvas: ".k-f4d-menu", app: ".k-f4d-menu", props: ["width", "background-color", "border-top-left-radius"] },
  { name: "item", role: "item", canvas: ".k-f4d-menu button", app: ".k-f4d-menu button", props: ["height", "font-size", "color", "texts"] },
  { name: "dot", role: "dot", canvas: ".k-f4d-dot", app: ".k-f4d-dot", props: ["width", "height", "background-color"] },
];
const TABLE_PAIRS: FidelityPair[] = [
  { name: "tbar", role: "tbar", canvas: ".k-f4d-tbar", app: ".k-f4d-tbar", props: ["height", "background-color"] },
  { name: "tbtn", role: "tbtn", canvas: ".k-f4d-tbar button", app: ".k-f4d-tbar button", props: ["height", "font-size", "color", "opacity", "texts"] },
];
const NOTE_PAIRS: FidelityPair[] = [{ name: "note", role: "note", canvas: ".k-f4d-editnote", app: ".k-f4d-editnote", props: ["font-size", "color", "texts"] }];
const STATES: { id: string; pairs: FidelityPair[]; setup: (page: Page, w: number) => Promise<void> }[] = [
  {
    id: "f4v2-editor-image-off",
    pairs: BAR_PAIRS,
    setup: async (page, w) => {
      await open(page, "plain", w);
      await expect(tool(page, "画像")).toBeDisabled();
    },
  },
  {
    id: "f4v2-editor-color",
    pairs: COLOR_PAIRS,
    setup: async (page, w) => {
      await open(page, "plain", w);
      await selectAll(page);
      await tool(page, "文字の色").click();
      await expect(page.getByRole("menu", { name: "文字の色", exact: true })).toBeVisible();
    },
  },
  {
    id: "f4v2-editor-table",
    pairs: TABLE_PAIRS,
    setup: async (page, w) => {
      await open(page, "empty", w);
      await insertTable(page);
      await expect(tableBar(page)).toBeVisible();
    },
  },
  {
    id: "f4v2-editor-paste-fail",
    pairs: NOTE_PAIRS,
    setup: async (page, w) => {
      await open(page, "plain", w);
      await body(page).click();
      await paste(page, { "text/plain": Array.from({ length: 30 }, (_, i) => `${"  ".repeat(i)}- 段 ${i}`).join("\n") });
      await expect(page.getByRole("status")).toHaveText(NOTICE);
    },
  },
];
for (const s of STATES) {
  test(`K568-UI-018 下絵との突き合わせ（${s.id}）：幅 375・768・1440 で ${s.id === "f4v2-editor-image-off" ? "画像のボタン（薄く・押せない）" : s.id === "f4v2-editor-color" ? "文字の色のメニュー（幅・項目の高さと字・色の点）" : s.id === "f4v2-editor-table" ? "表の道具（高さ・ボタンの字・押せない行を消す）" : "貼れなかったときの知らせの字"}が下絵と同じ値`, async ({ browser }) => {
    for (const w of WIDTHS) {
      const { rows, bad } = await matchMock(browser, s.id, w, (page) => s.setup(page, w), { base: "/dev/mock/f4v2", pairs: s.pairs, blur: true });
      expect(rows.length, `${s.id} 幅 ${w}：比べた値が 0 件`).toBeGreaterThan(0);
      expect(bad, bad.join("\n")).toEqual([]);
    }
  });
}
