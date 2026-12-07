// K-587「本文の道具：書式の道具（見出し・並び・引用・コードの囲み・区切りの線・寄せ・上付き／下付き・画像は押せない形）」の試験（実 Chrome・実装より先に積む）。
//   的：開発用の置き場 /dev/mock/f4v2-editor/f4v2-editor-format（K-567 の頁と同じ作りで、K-587 が持つ見出し。?doc=empty|plain|full・?mode=edit|read）。
//     頁の出し物は K-567 と同じ（data-testid の doc-json・doc-text・doc-verdict）。口は網の手前で 599 にして、呼ばれないことも見る。
//   見ること：見出しと並びのメニューの名前・項目・押した結果（部品の出す文書の木）・メニューのキーボード・引用／コードの囲み／区切りの線・
//     寄せ 4 つ・上付き／下付き・画像は押せない・帯が狭い幅で帯の中で横に送られる・下絵（帯の全体）との突き合わせ。
//   画面に出す字と並びは下絵（features/F4/doc の DocBar）が正。メニューの項目の名前（見出し 1・2・3・本文／箇条書き・番号つき・チェック）は
//   出来合いの部品の項目を日本語にした名前で、K-587 の「画面の文」の勧めのとおり。
//   K-1451・K-1452（2026-12-02）で固定の帯を外した（D-128.201）：見出し・並び・引用・コードの囲み・区切りの線・画像は「/」の小窓、寄せ・上付き・下付きは浮く帯。
//   帯の全体の下絵 f4v2-editor-image-off との突き合わせ（K587-UI-009）は帯が無くなったので消し、浮く帯と小窓の見た目は K1451-UI-016・K1452-UI-014 が v104-notion の絵と比べる。
//   コードの囲みの中の寄せが押せない形は K1451-UI-012、コードの囲みを段落に戻すのは K1453-UI-014（⋮⋮の『本文に戻す』）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Page } from "@playwright/test";
import { hydrated } from "../_lib/hydrated";
import { BUBBLE, SLASH, pickAlign, pickBlock, slashItem } from "./doc-tools-kit";

type Node = {
  type: string;
  attrs?: Record<string, unknown>;
  content?: Node[];
  text?: string;
  marks?: { type: string; attrs?: Record<string, unknown> }[];
};
const BASE = "/dev/mock/f4v2-editor/f4v2-editor-format";
const WIDTHS = [375, 768, 1440] as const;

async function open(page: Page, doc: string, width = 1440) {
  await page.route(/127\.0\.0\.1:38617/, (route) => route.fulfill({ status: 404, body: "" }));
  await page.route(/\/api\//, (route) => route.fulfill({ status: 599, body: "部品は口を呼ばない" }));
  await page.setViewportSize({ width, height: width === 375 ? 812 : 900 });
  const res = await page.goto(`${BASE}?doc=${doc}`);
  expect(res?.status(), "頁を開けない").toBe(200);
  await expect(page.locator('[data-mock="f4v2-editor-format"]')).toBeVisible();
  // 本文の部品ができ終わるのを待つ（帯の道具は部品ができた後に描き直される。前に掴むと「DOM に付いていない」で落ちる）
  await expect(page.getByRole("textbox", { name: "本文", exact: true })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

const body = (page: Page) => page.getByRole("textbox", { name: "本文", exact: true });
// 字の道具（寄せ・上付き・下付き）は字を選ぶと浮く帯『選んだ字の道具』（K-1451）。部品の道具（見出し・並び・引用・コードの囲み・区切りの線・画像）は
//   行の頭の「/」の小窓『部品を入れる』（K-1452・D-128.201）。前は固定の帯『本文の道具』のメニュー（見出し・並び）と道具だった
const bar = (page: Page) => page.getByRole("toolbar", { name: BUBBLE, exact: true });
const tool = (page: Page, name: string) => bar(page).getByRole("button", { name, exact: true });
const slashBox = (page: Page) => page.getByRole("listbox", { name: SLASH, exact: true });
const alignMenu = (page: Page) => page.getByRole("menu", { name: "寄せ", exact: true });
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
const hasMark = (n: Node, mark: string, text?: string) =>
  find(
    n,
    (x) => x.type === "text" && (text === undefined || x.text === text) && !!x.marks?.some((m) => m.type === mark),
  ).length > 0;
const levels = (n: Node) => find(n, (x) => x.type === "heading").map((h) => h.attrs?.["level"]);

async function typeFresh(page: Page, text: string) {
  await body(page).click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("Backspace");
  await page.keyboard.type(text);
}
const overflowX = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
/** いまの行の字を全部選ぶ（Home → Shift+End）。浮く帯が出るまで待つ。
 *  キーは焦点の在る所に届く。焦点が本文に無いと Home が帯の道具の間を動く（moveInBubble）だけで字を選ばないので、先に焦点が本文に在るのを待つ（K-1548） */
async function selectLine(page: Page) {
  await expect(body(page), "字を選ぶ前の焦点は本文").toBeFocused();
  await page.keyboard.press("Home");
  await page.keyboard.press("Shift+End");
  await expect(bar(page)).toBeVisible();
}
/** 『寄せ』のメニューの項目をマウスで選び、メニューが消えて焦点が本文に戻るまで待ち、段の行の終わりを押して字の選びを外す（K-1548）。
 *  部品はマウスで選ぶと焦点を本文へ戻す（K1451-UI-008）が、本文へ戻すのは次の描画の前（doc-bar-live.tsx の AlignTool の requestAnimationFrame）。
 *  焦点が本文に戻った後も、ProseMirror（prosemirror-view の DOMObserver.flush）は「焦点が来てから 200 ミリ秒の内・本文を押してから 300 ミリ秒の外に
 *  選びが文書の頭へ畳まれた」のを「焦点のときにブラウザが選びを頭へ戻した」と見て、前の選び（行の全部）を戻す。
 *  そのため選んだ直後の Home（文書の頭＝1 行目の頭）は打ち消され、次の「/」が選んだ字を置き換える
 *  （葉の CI 47722046970・47801912431 の K587-UI-004：「支払期日」が消えて空の見出しになった。後の回は焦点が本文に在るのを確かめた後の Home でも起きた）。
 *  段の行の終わりを押すと本文を押した時刻が残り、この戻しは起きない。押す所は段の右の端（closeAlignMenu の押す所の真ん中と離す：
 *  500 ミリ秒の内に近い所を続けて押すと ProseMirror が 2 回・3 回の押しと見て段を丸ごと選ぶ）。浮く帯が消える＝部品の選びが畳まれた、まで待つ */
async function alignByMouse(page: Page, name: Parameters<typeof pickAlign>[1]) {
  await pickAlign(page, name);
  await expect(alignMenu(page), `${name} を選んだ後に『寄せ』のメニューが閉じる`).toHaveCount(0);
  // 選んだときに頼んだ描画の前の手（本文へ焦点を戻す requestAnimationFrame）が済むまで 2 つ描画を送る。済む前の焦点を読んで先へ進まない
  await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
  await expect(body(page), `${name} をマウスで選んだ後の焦点は本文`).toBeFocused();
  const block = body(page).locator("p, h2, h3, h4").first();
  const box = await block.boundingBox();
  expect(box, `${name} を選んだ後に押す段が見えない`).not.toBeNull();
  await block.click({ position: { x: Math.max(1, (box?.width ?? 2) - 4), y: (box?.height ?? 2) / 2 } });
  await expect(bar(page), `${name} を選んだ後に段の行の終わりを押すと字の選びが外れる`).toBeHidden();
  await expect(body(page), `${name} を選んで段を押した後の焦点は本文`).toBeFocused();
}
/** 『寄せ』のメニューを Esc で閉じ、閉じ終わってから本文の最初の段落を押して焦点を本文に戻す（K-1548）。
 *  Esc の後の焦点は帯の『寄せ』（K587-UI-007）なので、そのまま Home を押すと帯の道具の間を動くだけになる（K587-UI-008 と同じ戻し方） */
async function closeAlignMenu(page: Page) {
  await page.keyboard.press("Escape");
  await expect(alignMenu(page), "Esc で『寄せ』のメニューが閉じる").toHaveCount(0);
  await body(page).locator("p").first().click();
  await expect(body(page), "段を押した後の焦点は本文").toBeFocused();
}
/** 小窓の項目が押せない形か（いまの行の頭で「/」を打って読み、Esc で閉じて「/」を消す） */
async function slashOff(page: Page, name: string) {
  await hydrated(page);
  await page.keyboard.press("Home");
  await page.keyboard.type("/");
  await expect(slashBox(page)).toBeVisible();
  const item = slashItem(page, name);
  const off = (await item.isDisabled()) || (await item.getAttribute("aria-disabled")) === "true";
  await page.keyboard.press("Escape");
  await page.keyboard.press("Backspace");
  return off;
}

test("K587-UI-001 見出し（K-1452 で替えた：「/」の小窓）：行の頭の「/」から『見出し 1』『見出し 2』『見出し 3』を選ぶと level 2・3・4 の見出し、『本文』で段落に戻る。文は消えず「/」も残らない", async ({
  page,
}) => {
  await open(page, "empty");
  await typeFresh(page, "目的");
  for (const [item, level] of [
    ["見出し 1", 2],
    ["見出し 2", 3],
    ["見出し 3", 4],
  ] as const) {
    await pickBlock(page, item);
    await expect.poll(async () => levels(await outDoc(page)), item).toEqual([level]);
  }
  await pickBlock(page, "本文");
  await expect.poll(async () => levels(await outDoc(page))).toEqual([]);
  expect(await outText(page)).toBe("目的");
  await expect(page.getByTestId("doc-verdict")).toHaveText("ok");
});

test("K587-UI-002 並び（K-1452 で替えた）：「/」の『箇条書き』は項目が増え空の項目で Enter を押すと抜ける（素の文字は「- 」の行）・『番号つき』は orderedList・『チェック』は箱が出て押すと checked が真偽に変わる。並びの中で別の並びを選ぶと並びの種類が変わり、『本文』で段落に戻る", async ({
  page,
}) => {
  await open(page, "empty");
  await body(page).click();
  await pickBlock(page, "箇条書き");
  await page.keyboard.type("明細を集める");
  await page.keyboard.press("Enter");
  await page.keyboard.type("請求書を作る");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await page.keyboard.type("終わり");
  await expect.poll(async () => find(await outDoc(page), (n) => n.type === "listItem").length).toBe(2);
  expect(await outText(page)).toBe("- 明細を集める\n- 請求書を作る\n終わり");

  await typeFresh(page, "");
  await pickBlock(page, "番号つき");
  await page.keyboard.type("一つ目");
  await page.keyboard.press("Enter");
  await page.keyboard.type("二つ目");
  await expect.poll(async () => find(await outDoc(page), (n) => n.type === "orderedList").length).toBe(1);
  expect(find(await outDoc(page), (n) => n.type === "listItem").length).toBe(2);
  expect(await outText(page)).toBe("- 一つ目\n- 二つ目");
  await pickBlock(page, "箇条書き");
  await expect.poll(async () => find(await outDoc(page), (n) => n.type === "bulletList").length).toBe(1);
  expect(find(await outDoc(page), (n) => n.type === "orderedList").length).toBe(0);

  await typeFresh(page, "");
  await pickBlock(page, "チェック");
  await page.keyboard.type("送ったあとに控える");
  await expect
    .poll(async () => find(await outDoc(page), (n) => n.type === "taskItem" && n.attrs?.["checked"] === false).length)
    .toBe(1);
  expect(await outText(page)).toBe("[ ] 送ったあとに控える");
  const box = body(page).getByRole("checkbox");
  await box.click();
  await expect
    .poll(async () => find(await outDoc(page), (n) => n.type === "taskItem" && n.attrs?.["checked"] === true).length)
    .toBe(1);
  expect(await outText(page)).toBe("[x] 送ったあとに控える");
  await box.click();
  await expect
    .poll(async () => find(await outDoc(page), (n) => n.type === "taskItem" && n.attrs?.["checked"] === true).length)
    .toBe(0);
  await body(page).getByText("送ったあとに控える", { exact: true }).click();
  await pickBlock(page, "本文");
  await expect.poll(async () => find(await outDoc(page), (n) => n.type === "taskList").length).toBe(0);
  expect(await outText(page)).toBe("送ったあとに控える");
  await expect(page.getByTestId("doc-verdict")).toHaveText("ok");
});

test("K587-UI-003 引用・コードの囲み・区切りの線（K-1452 で替えた）：「/」の『引用』で blockquote（素の文字は「> 」）・引用の中で『本文』を選ぶと引用から出る・『コードの囲み』で字のある行が codeBlock（中は印の無い字・改行を持てる）・『区切りの線』で horizontalRule が入り、字を出さない", async ({
  page,
}) => {
  await open(page, "empty");
  await body(page).click();
  await pickBlock(page, "引用");
  await page.keyboard.type("先月と同じ書式で");
  await expect.poll(async () => find(await outDoc(page), (n) => n.type === "blockquote").length).toBe(1);
  expect(await outText(page)).toBe("> 先月と同じ書式で");
  await pickBlock(page, "本文");
  await expect.poll(async () => find(await outDoc(page), (n) => n.type === "blockquote").length).toBe(0);
  expect(await outText(page)).toBe("先月と同じ書式で");
  await typeFresh(page, "a = 1");
  await pickBlock(page, "コードの囲み");
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await page.keyboard.type("b = 2");
  await expect.poll(async () => find(await outDoc(page), (n) => n.type === "codeBlock").length).toBe(1);
  expect(await outText(page)).toBe("a = 1\nb = 2");
  expect(
    find(await outDoc(page), (n) => n.type === "codeBlock").every((c) =>
      (c.content ?? []).every((t) => !t.marks?.length),
    ),
  ).toBe(true);
  await typeFresh(page, "上");
  await page.keyboard.press("Enter");
  await pickBlock(page, "区切りの線");
  await page.keyboard.type("下");
  await expect.poll(async () => find(await outDoc(page), (n) => n.type === "horizontalRule").length).toBe(1);
  expect(await outText(page)).toBe("上\n下");
  await expect(body(page).locator("hr")).toHaveCount(1);
  await expect(page.getByTestId("doc-verdict")).toHaveText("ok");
});

test("K587-UI-004 寄せ（K-1451 で替えた：浮く帯の『寄せ』のメニュー）：字を選んで『中央』『右寄せ』『両端』を選ぶと段落と見出しの textAlign が center・right・justify になり、見た目の text-align も同じ。選んでいる寄せは aria-checked が真で、『左寄せ』で左に戻る（textAlign は無いか left）", async ({
  page,
}) => {
  await open(page, "empty");
  await typeFresh(page, "支払期日");
  for (const [name, value] of [
    ["中央", "center"],
    ["右寄せ", "right"],
    ["両端", "justify"],
  ] as const) {
    await selectLine(page);
    await alignByMouse(page, name);
    await expect
      .poll(async () => find(await outDoc(page), (n) => n.type === "paragraph")[0]?.attrs?.["textAlign"], name)
      .toBe(value);
    await selectLine(page);
    await tool(page, "寄せ").click();
    await expect(page.getByRole("menuitemradio", { name, exact: true })).toHaveAttribute("aria-checked", "true");
    await closeAlignMenu(page);
    expect(
      await body(page)
        .locator("p")
        .first()
        .evaluate((e) => getComputedStyle(e).textAlign),
      name,
    ).toBe(value);
  }
  await selectLine(page);
  await alignByMouse(page, "左寄せ");
  await expect
    .poll(async () =>
      [undefined, "left"].includes(
        find(await outDoc(page), (n) => n.type === "paragraph")[0]?.attrs?.["textAlign"] as string | undefined,
      ),
    )
    .toBe(true);
  await pickBlock(page, "見出し 2");
  await expect
    .poll(() => outText(page), "「/」の小窓で見出しにしても字は残る（選んだ字を「/」で置き換えない）")
    .toBe("支払期日");
  await selectLine(page);
  await alignByMouse(page, "中央");
  await expect
    .poll(async () => find(await outDoc(page), (n) => n.type === "heading")[0]?.attrs?.["textAlign"])
    .toBe("center");
  expect(await outText(page)).toBe("支払期日");
  await expect(page.getByTestId("doc-verdict")).toHaveText("ok");
});

test("K587-UI-005 上付き・下付き（K-1451 で替えた：浮く帯）：字を選んで『上付き』を押すと superscript・『下付き』を押すと subscript に替わり（同時には付かない）、もう一度押すと外れる。素の文字は変わらない", async ({
  page,
}) => {
  await open(page, "empty");
  await typeFresh(page, "m2");
  await page.keyboard.press("Shift+ArrowLeft");
  await tool(page, "上付き").click();
  await expect.poll(async () => hasMark(await outDoc(page), "superscript", "2")).toBe(true);
  await expect(tool(page, "上付き")).toHaveAttribute("aria-pressed", "true");
  await tool(page, "下付き").click();
  await expect.poll(async () => hasMark(await outDoc(page), "subscript", "2")).toBe(true);
  expect(hasMark(await outDoc(page), "superscript")).toBe(false);
  await tool(page, "下付き").click();
  await expect.poll(async () => hasMark(await outDoc(page), "subscript")).toBe(false);
  expect(await outText(page)).toBe("m2");
});

test("K587-UI-006 画像は押せない形（K-1452 で替えた：「/」の小窓の『画像』）：『画像』は押せない形で title に『まだ使えません』。押しても文書は変わらず、ファイルの選びも出ない。画像の置き場を持つ文書は読み込める", async ({
  page,
}) => {
  await open(page, "full");
  await expect(body(page).getByRole("img", { name: "先月の請求書の見本.png", exact: true })).toBeVisible();
  await hydrated(page);
  await body(page).locator("p").first().click();
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await page.keyboard.type("/");
  const btn = slashItem(page, "画像");
  await expect(btn).toBeVisible();
  expect((await btn.isDisabled()) || (await btn.getAttribute("aria-disabled")) === "true").toBe(true);
  await expect(btn).toHaveAttribute("title", "まだ使えません");
  const before = JSON.stringify(await outDoc(page));
  let chooser = false;
  page.on("filechooser", () => (chooser = true));
  await btn.click({ force: true });
  expect(JSON.stringify(await outDoc(page))).toBe(before);
  expect(chooser).toBe(false);
});

test("K587-UI-007 メニューのキーボード（K-1451 で替えた：浮く帯の『寄せ』）：字を選んで『寄せ』に焦点を置き Enter で開き、↓ で次の項目・Enter で選び、閉じて『寄せ』に戻る。Esc で閉じて戻る。開いている間だけ aria-expanded が真", async ({
  page,
}) => {
  await open(page, "empty");
  await typeFresh(page, "確認");
  await selectLine(page);
  await tool(page, "寄せ").focus();
  await expect(tool(page, "寄せ")).toHaveAttribute("aria-expanded", "false");
  await page.keyboard.press("Enter");
  const menu = page.getByRole("menu", { name: "寄せ", exact: true });
  await expect(menu).toBeVisible();
  await expect(tool(page, "寄せ")).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(menu).toHaveCount(0);
  await expect(tool(page, "寄せ")).toBeFocused();
  await expect
    .poll(async () => find(await outDoc(page), (n) => n.type === "paragraph")[0]?.attrs?.["textAlign"])
    .toBe("center");
  await page.keyboard.press("Enter");
  await expect(menu).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(tool(page, "寄せ")).toBeFocused();
  await expect(tool(page, "寄せ")).toHaveAttribute("aria-expanded", "false");
});

test("K587-UI-008 幅 375・768・1440（K-1451・K-1452 で替えた）：浮く帯・『寄せ』のメニュー・「/」の小窓は画面の外にはみ出さない。頁の横のはみ出しは 0", async ({
  page,
}) => {
  for (const w of WIDTHS) {
    await open(page, "full", w);
    expect(await overflowX(page), `幅 ${w}`).toBe(0);
    await body(page).locator("p").first().click();
    await selectLine(page);
    const bb = (await bar(page).boundingBox())!;
    expect(bb.x, `幅 ${w} の帯`).toBeGreaterThanOrEqual(0);
    expect(bb.x + bb.width, `幅 ${w} の帯`).toBeLessThanOrEqual(w);
    await tool(page, "寄せ").click();
    const mb = (await page.getByRole("menu", { name: "寄せ", exact: true }).boundingBox())!;
    expect(mb.x, `幅 ${w} の寄せのメニュー`).toBeGreaterThanOrEqual(0);
    expect(mb.x + mb.width, `幅 ${w} の寄せのメニュー`).toBeLessThanOrEqual(w);
    await page.keyboard.press("Escape");
    // Esc の後の焦点は帯の『寄せ』（K587-UI-007）。本文の段を押して焦点を戻してから「/」を打つ
    await body(page).locator("p").first().click();
    await page.keyboard.press("End");
    await page.keyboard.press("Enter");
    await page.keyboard.type("/");
    await expect(slashBox(page)).toBeVisible();
    const sb = (await slashBox(page).boundingBox())!;
    expect(sb.x, `幅 ${w} の小窓`).toBeGreaterThanOrEqual(0);
    expect(sb.x + sb.width, `幅 ${w} の小窓`).toBeLessThanOrEqual(w);
    await page.keyboard.press("Escape");
    expect(await overflowX(page), `幅 ${w}：開いた後`).toBe(0);
  }
});

const CELL_AND_QUOTE_AND_ITEM = [
  ["表のセル", (page: Page) => body(page).locator("td").first()],
  ["引用", (page: Page) => body(page).locator("blockquote p").first()],
  ["箇条書きの項目", (page: Page) => body(page).getByText("明細を集める", { exact: true })],
  ["チェックの項目", (page: Page) => body(page).getByText("送った", { exact: true })],
] as const;
const IN_LIST = new Set(["箇条書きの項目", "チェックの項目"]);

test("K587-UI-010 置けない場所では押せない形（K-1452 で替えた：「/」の小窓）：表のセル・引用の中の行の頭の「/」では『区切りの線』と見出し 1・2・3 と番号つきが押せない形（本文は押せる）で、押しても文書は変わらない。箇条書きの項目・チェックの項目の中では『区切りの線』と見出し 1・2・3 が押せない形で番号つきは押せ、チェックの項目の中で番号つきを選ぶと並びの種類が番号つきに替わって文書は通る（置ける場所は K-584 と同じ）", async ({
  page,
}) => {
  await open(page, "full");
  for (const [name, where] of CELL_AND_QUOTE_AND_ITEM) {
    await where(page).click();
    expect(await slashOff(page, "区切りの線"), `${name}：区切りの線`).toBe(true);
    for (const h of ["見出し 1", "見出し 2", "見出し 3"]) expect(await slashOff(page, h), `${name}：${h}`).toBe(true);
    expect(await slashOff(page, "本文"), `${name}：本文`).toBe(false);
    expect(await slashOff(page, "番号つき"), `${name}：番号つき`).toBe(!IN_LIST.has(name));
    await expect(page.getByTestId("doc-verdict")).toHaveText("ok");
  }
  await body(page).locator("td").first().click();
  const cellBefore = JSON.stringify(await outDoc(page));
  await page.keyboard.press("Home");
  await page.keyboard.type("/");
  await slashItem(page, "区切りの線").click({ force: true });
  await page.keyboard.press("Escape");
  await page.keyboard.press("Backspace");
  await expect.poll(async () => JSON.stringify(await outDoc(page))).toBe(cellBefore);
  // チェックの項目の中で『番号つき』：入れ子にせず、並びの種類を付け替える（taskItem の中に並びは置けない）
  await body(page).getByText("送った", { exact: true }).click();
  await pickBlock(page, "番号つき");
  await expect.poll(async () => find(await outDoc(page), (n) => n.type === "taskItem").length).toBe(0);
  const after = await outDoc(page);
  expect(
    find(after, (n) => n.type === "orderedList").some((l) => JSON.stringify(l).includes("送った")),
    "チェックの項目だった字が番号つきの並びの中に在る",
  ).toBe(true);
  await expect(page.getByTestId("doc-verdict")).toHaveText("ok");
});

test("K587-UI-011 置ける場所に戻すと押せる（K-1452 で替えた）：引用の中では「/」の『区切りの線』・見出し 1・番号つきが押せない形で、引用の中で『本文』を選んで引用から出すと押せる形に戻り、『区切りの線』を選ぶと文書は validateDoc を通る形のまま", async ({
  page,
}) => {
  await open(page, "empty");
  await typeFresh(page, "先月と同じ");
  await pickBlock(page, "引用");
  expect(await slashOff(page, "区切りの線")).toBe(true);
  await pickBlock(page, "本文");
  await expect.poll(async () => find(await outDoc(page), (n) => n.type === "blockquote").length).toBe(0);
  expect(await slashOff(page, "区切りの線")).toBe(false);
  expect(await slashOff(page, "見出し 1")).toBe(false);
  expect(await slashOff(page, "番号つき")).toBe(false);
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await pickBlock(page, "区切りの線");
  await expect.poll(async () => find(await outDoc(page), (n) => n.type === "horizontalRule").length).toBe(1);
  await expect(page.getByTestId("doc-verdict")).toHaveText("ok");
});
