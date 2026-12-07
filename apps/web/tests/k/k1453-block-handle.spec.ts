// K-1453「行の左の「＋」と「⋮⋮」（@tiptap/extension-drag-handle-react）・スマホは「⋮⋮」だけ・空の行の案内（Placeholder）・行の溝」の試験（実 Chrome・実装より先に積む）。
//   的：開発用の置き場 /dev/mock/f4v2-editor/f4v2-editor-tools（本物の編集の部品・doc-json に onChange に渡った文書の木）。
//     ?doc=full の一番上の段は 見出し「目的」→ 見出し「小さい見出し」→ 見出し「薄い見出し」→ 段落 … の順。
//   見ること：ホバーで左に＋と⋮⋮・＋で下に行を足して「/」の小窓・⋮⋮でつかんで動かすと順が替わる・⋮⋮を押すとメニュー（上へ・下へ・複製・消す）・
//     端の行・幅 375 は⋮⋮だけ（押した行に出る）・空の行の案内は文書に入らない・溝で頁がはみ出さない・読む形には出ない。
//   正の絵は v104-notion-hover（幅 1440・375）。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  PLACEHOLDER,
  body,
  bubbleTool,
  isOff,
  openEditor,
  outDoc,
  outText,
  overflowX,
  slashBox,
  slashItem,
  topTexts,
  tops,
} from "./doc-tools-kit";

const ST = "f4v2-editor-tools";
const open = (page: Page, doc: string, width = 1440, mode = "edit") => openEditor(page, ST, doc, width, mode);
const PLUS = "下に部品を足す";
const GRIP = "動かす・ほかの操作";
const plus = (page: Page) => page.getByRole("button", { name: PLUS, exact: true });
const grip = (page: Page) => page.getByRole("button", { name: GRIP, exact: true });
const gmenu = (page: Page) => page.getByRole("menu", { name: GRIP, exact: true });
const gitem = (page: Page, name: string) => gmenu(page).getByRole("menuitem", { name, exact: true });
/** 本文の一番上の n 番目の段（0 から） */
const block = (page: Page, n: number): Locator => body(page).locator(":scope > *").nth(n);
async function hoverBlock(page: Page, n: number) {
  await block(page, n).hover();
  await expect(grip(page)).toBeVisible();
  // 印は前の段に出たまま後から動く（floating-ui）。⋮⋮の縦の真ん中が段 n の箱の中に来るまで待つ
  await expect
    .poll(async () => {
      const b = await block(page, n).boundingBox();
      const g = await grip(page).boundingBox();
      if (!b || !g) return false;
      const mid = g.y + g.height / 2;
      return mid >= b.y && mid <= b.y + b.height;
    })
    .toBe(true);
}
/** ⋮⋮ を押してメニューの項目を選ぶ */
async function gripPick(page: Page, n: number, item: string) {
  await hoverBlock(page, n);
  await grip(page).click();
  await gitem(page, item).click();
}

test("K1453-UI-001 ホバーで＋と⋮⋮：幅 1440 で 2 つ目の段「小さい見出し」にマウスを乗せると、その段の左に『下に部品を足す』（＋）と『動かす・ほかの操作』（⋮⋮）が出る。2 つとも段の字より左で、縦は段の中。押す的の高さは 24px 以上", async ({
  page,
}) => {
  await open(page, "full");
  await hoverBlock(page, 1);
  await expect(plus(page)).toBeVisible();
  const b = (await block(page, 1).boundingBox())!;
  for (const l of [plus(page), grip(page)]) {
    const r = (await l.boundingBox())!;
    expect(r.x + r.width).toBeLessThanOrEqual(b.x + 1);
    expect(r.y + r.height / 2).toBeGreaterThanOrEqual(b.y);
    expect(r.y + r.height / 2).toBeLessThanOrEqual(b.y + b.height);
    expect(r.height).toBeGreaterThanOrEqual(24);
  }
});

test("K1453-UI-002 ＋で下に足す：1 つの段落の本文で段落に乗せて＋を押すと、その下に空の行が入って「/」の小窓が開く。『チェック』を押すと一番上の段は 段落・チェックの並び の順になり、上の段落の字は変わらない", async ({
  page,
}) => {
  await open(page, "plain");
  await hoverBlock(page, 0);
  await plus(page).click();
  await expect(slashBox(page)).toBeVisible();
  await slashItem(page, "チェック").click();
  await expect.poll(async () => tops(await outDoc(page))).toEqual(["paragraph", "taskList"]);
  expect(topTexts(await outDoc(page))[0]).toBe("先月の請求書の見本を見て書式をそろえる。");
});

test("K1453-UI-003 空の行で＋：空の本文の行で＋を押すと、行は増えずにその行で「/」の小窓が開く。Esc で閉じると文書は「/」の 1 段落だけ", async ({
  page,
}) => {
  await open(page, "empty");
  await body(page).click();
  await hoverBlock(page, 0);
  await plus(page).click();
  await expect(slashBox(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect.poll(() => outText(page)).toBe("/");
  expect(tops(await outDoc(page))).toEqual(["paragraph"]);
});

test("K1453-UI-004 ⋮⋮でつかんで動かす：2 つ目の段「小さい見出し」の⋮⋮をつかんで 1 つ目の段「目的」の上半分へ動かすと、onChange に渡った文書の一番上の段の順が 小さい見出し → 目的 に替わり、ほかの段の数は変わらない", async ({
  page,
}) => {
  await open(page, "full");
  const before = await outDoc(page);
  await hoverBlock(page, 1);
  const g = (await grip(page).boundingBox())!;
  const t = (await block(page, 0).boundingBox())!;
  await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2);
  await page.mouse.down();
  await page.mouse.move(t.x + t.width / 2, t.y + 2, { steps: 12 });
  await page.mouse.up();
  await expect.poll(async () => topTexts(await outDoc(page)).slice(0, 2)).toEqual(["小さい見出し", "目的"]);
  expect((await outDoc(page)).content?.length).toBe(before.content?.length);
  await expect(page.getByTestId("doc-verdict")).toHaveText("ok");
});

test("K1453-UI-005 ⋮⋮を押すとメニュー：⋮⋮を押すと名前『動かす・ほかの操作』のメニューが開き、項目は 上へ動かす・下へ動かす・複製する・本文に戻す・消す。1 つ目の段で『下へ動かす』を押すと 目的 と 小さい見出し が入れ替わる。Esc でメニューは閉じる", async ({
  page,
}) => {
  await open(page, "full");
  await hoverBlock(page, 0);
  await grip(page).click();
  expect(
    await gmenu(page)
      .getByRole("menuitem")
      .evaluateAll((els) => els.map((e) => e.textContent?.trim())),
  ).toEqual(["上へ動かす", "下へ動かす", "複製する", "本文に戻す", "消す"]);
  await page.keyboard.press("Escape");
  await expect(gmenu(page)).toBeHidden();
  await gripPick(page, 0, "下へ動かす");
  await expect.poll(async () => topTexts(await outDoc(page)).slice(0, 2)).toEqual(["小さい見出し", "目的"]);
});

test("K1453-UI-006 複製する・消す：1 つ目の段で『複製する』を押すと「目的」の段が 2 つ続き、段の数が 1 増える。『消す』で 1 つ消えて元の数に戻る。Ctrl／⌘+Z で消す前に戻る", async ({
  page,
}) => {
  await open(page, "full");
  const n = (await outDoc(page)).content!.length;
  await gripPick(page, 0, "複製する");
  await expect.poll(async () => topTexts(await outDoc(page)).slice(0, 2)).toEqual(["目的", "目的"]);
  expect((await outDoc(page)).content!.length).toBe(n + 1);
  await gripPick(page, 0, "消す");
  await expect.poll(async () => (await outDoc(page)).content!.length).toBe(n);
  await body(page).click();
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(async () => (await outDoc(page)).content!.length).toBe(n + 1);
});

test("K1453-UI-007 端の行：一番上の段では『上へ動かす』、一番下の段では『下へ動かす』が押せない形（aria-disabled）。段落では『本文に戻す』も押せない形。押しても順は変わらない", async ({
  page,
}) => {
  await open(page, "plain");
  await hoverBlock(page, 0);
  await grip(page).click();
  expect(await isOff(gitem(page, "上へ動かす"))).toBe(true);
  expect(await isOff(gitem(page, "下へ動かす"))).toBe(true);
  expect(await isOff(gitem(page, "本文に戻す")), "段落では本文に戻すも押せない").toBe(true);
  await gitem(page, "上へ動かす").click({ force: true });
  await expect.poll(async () => topTexts(await outDoc(page))).toEqual(["先月の請求書の見本を見て書式をそろえる。"]);
});

test("K1453-UI-008 幅 375 は⋮⋮だけ：幅 375 で 2 つ目の段を押す（カーソルを置く）と、その段の左に⋮⋮が出て、＋は描かれない（要素が 0 個）。⋮⋮→『上へ動かす』で 小さい見出し が一番上になる。頁の横のはみ出しは 0", async ({
  page,
}) => {
  await open(page, "full", 375);
  await block(page, 1).click();
  await expect(grip(page)).toBeVisible();
  await expect(plus(page), "＋は描かない（隠すのではなく出さない）").toHaveCount(0);
  const g = (await grip(page).boundingBox())!;
  expect(g.x).toBeGreaterThanOrEqual(0);
  expect(g.height).toBeGreaterThanOrEqual(24);
  await grip(page).click();
  await gitem(page, "上へ動かす").click();
  await expect.poll(async () => topTexts(await outDoc(page))[0]).toBe("小さい見出し");
  expect(await overflowX(page)).toBe(0);
});

test("K1453-UI-009 空の行の案内：空の本文に入ると、その行に案内「「/」で見出し・チェック・表などを入れる。そのまま書いてもよい」が薄い字で出る。案内は文書に入らない（content は空）。1 字打つと案内は消える", async ({
  page,
}) => {
  await open(page, "empty");
  await body(page).click();
  const p = body(page).locator("p").first();
  await expect(p).toHaveAttribute("data-placeholder", PLACEHOLDER);
  const shown = await p.evaluate((e) => getComputedStyle(e, "::before").content);
  expect(shown).toContain("「/」で見出し");
  expect(await outDoc(page)).toEqual({ type: "doc", content: [] });
  await page.keyboard.type("あ");
  await expect.poll(() => p.evaluate((e) => getComputedStyle(e, "::before").content)).toMatch(/^(none|normal|"")$/);
  await expect.poll(() => outText(page)).toBe("あ");
});

test("K1453-UI-010 案内はカーソルの在る空の行だけ：字のある段落の終わりで Enter を押して空の行を作ると、その行にだけ案内が出て、字のある行には出ない", async ({
  page,
}) => {
  await open(page, "plain");
  await body(page).click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.press("Enter");
  const ps = body(page).locator("p");
  await expect(ps.nth(1)).toHaveAttribute("data-placeholder", PLACEHOLDER);
  await expect(ps.nth(0)).not.toHaveAttribute("data-placeholder", PLACEHOLDER);
});

test("K1453-UI-011 行の溝：幅 1440・768・375 で、本文の字の左に⋮⋮（1440・768 は＋も）が入る溝があり、⋮⋮の左端は本文の箱の左端以上で、頁の横のはみ出しは 0", async ({
  page,
}) => {
  for (const w of [1440, 768, 375]) {
    await open(page, "full", w);
    if (w === 375) await block(page, 0).click();
    else await hoverBlock(page, 0);
    await expect(grip(page)).toBeVisible();
    const box = (await page.locator(".k-f4d-ed2").first().boundingBox())!;
    const g = (await grip(page).boundingBox())!;
    expect(g.x, `幅 ${w}`).toBeGreaterThanOrEqual(box.x);
    expect(await overflowX(page), `幅 ${w}`).toBe(0);
  }
});

test("K1453-UI-012 読む形には出ない：?mode=read で段にマウスを乗せても、＋と⋮⋮は出ない", async ({ page }) => {
  await open(page, "calm", 1440, "read");
  const read = page.getByTestId("doc-read");
  await expect(read).toBeVisible();
  await read.locator("h2").first().hover();
  await expect(grip(page)).toBeHidden();
  await expect(plus(page)).toBeHidden();
});

test("K1453-UI-014 本文に戻す：コードの囲みの段で浮く帯の『寄せ』は押せない形。⋮⋮→『本文に戻す』でその段が段落になり（字「a = 1」「b = 2」は残り、改行は段落の中の改行 hardBreak）、『寄せ』が押せる形に戻る。引用・見出し・箇条書きの段も段落になる。表・区切りの線・画像の段では『本文に戻す』は押せない形。文書は validateDoc を通る", async ({
  page,
}) => {
  await open(page, "full");
  const idx = async (type: string) => tops(await outDoc(page)).indexOf(type);
  const code = await idx("codeBlock");
  await block(page, code).click();
  await page.keyboard.press("Home");
  await page.keyboard.press("Shift+End");
  await expect(bubbleTool(page, "寄せ")).toBeVisible();
  expect(await isOff(bubbleTool(page, "寄せ"))).toBe(true);
  await page.keyboard.press("Escape");
  await gripPick(page, code, "本文に戻す");
  await expect.poll(async () => tops(await outDoc(page))[code]).toBe("paragraph");
  const back = (await outDoc(page)).content![code]!;
  expect(topTexts(await outDoc(page))[code]).toMatch(/a = 1[\s\S]*b = 2/);
  expect((back.content ?? []).map((c) => c.type)).toContain("hardBreak");
  await block(page, code).click();
  await page.keyboard.press("Home");
  await page.keyboard.press("Shift+End");
  await expect(bubbleTool(page, "寄せ")).toBeVisible();
  expect(await isOff(bubbleTool(page, "寄せ"))).toBe(false);
  await page.keyboard.press("Escape");
  for (const type of ["blockquote", "heading", "bulletList"]) {
    const i = await idx(type);
    await gripPick(page, i, "本文に戻す");
    await expect.poll(async () => tops(await outDoc(page))[i], type).toBe("paragraph");
  }
  for (const type of ["table", "horizontalRule", "image"]) {
    const i = await idx(type);
    await hoverBlock(page, i);
    await grip(page).click();
    expect(await isOff(gitem(page, "本文に戻す")), type).toBe(true);
    await page.keyboard.press("Escape");
  }
  await expect(page.getByTestId("doc-verdict")).toHaveText("ok");
});

test("K1453-UI-015 キーボードで⋮⋮のメニュー：本文で 2 つ目の段にカーソルを置いて Ctrl／⌘+/ を押すと、その段の『動かす・ほかの操作』のメニューが開いて最初の項目『上へ動かす』に焦点が在り、Enter で 小さい見出し が一番上になる。メニューは閉じて焦点は本文に戻る", async ({
  page,
}) => {
  await open(page, "full");
  await block(page, 1).click();
  await page.keyboard.press("ControlOrMeta+/");
  await expect(gmenu(page)).toBeVisible();
  await expect(gitem(page, "上へ動かす")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect.poll(async () => topTexts(await outDoc(page))[0]).toBe("小さい見出し");
  await expect(gmenu(page)).toBeHidden();
  await expect(body(page)).toBeFocused();
});

test("K1453-UI-013 人が確かめる：ホバーの＋と⋮⋮の見た目（薄い印・乗せた行の淡い面・行の字の位置が動かない）が正の絵 v104-notion-hover（幅 1440・375）と同じ作法。ここではホバーの前後で段の字の左端が動かないことだけを見る", async ({
  page,
}) => {
  await open(page, "full");
  const x0 = (await block(page, 1).boundingBox())!.x;
  await hoverBlock(page, 1);
  expect((await block(page, 1).boundingBox())!.x).toBe(x0);
});
