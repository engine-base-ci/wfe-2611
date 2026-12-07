// K-1452「行の頭の「/」で部品の小窓（@tiptap/suggestion）」の試験（実 Chrome・実装より先に積む）。
//   的：開発用の置き場 /dev/mock/f4v2-editor/f4v2-editor-tools（本物の編集の部品・doc-json に onChange に渡った文書の木）。
//   見ること：行の頭の「/」だけで開く・項目の並び・打った字で絞る・↑↓ Enter・押す・Esc／外で閉じる・字のある行の種類を変える・
//     置けない場所では押せない形・コードの囲みの中は開かない・画像は押せない形・幅 375・足した部品の版（3.32.2 にそろえる）。
//   正の絵は v104-notion-slash・v104-notion-side-slash（今の道具を全部残した 12 項目。下絵も同じ並び・D-128.207・answer=05455cb71c77）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import type { FidelityPair } from "../../../../scripts/ci/fidelity_compare.mjs";
import { matchMock } from "./stage2-match";
import {
  NO_HIT,
  SLASH_NAMES,
  body,
  find,
  isOff,
  openEditor,
  openSlash,
  outDoc,
  outText,
  overflowX,
  pickBlock,
  slashBox,
  slashItem,
  topTexts,
  tops,
} from "./doc-tools-kit";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../../../..");
const ST = "f4v2-editor-tools";
const open = (page: Page, doc: string, width = 1440) => openEditor(page, ST, doc, width);
const options = (page: Page) =>
  slashBox(page)
    .getByRole("option")
    .evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
const selected = (page: Page) =>
  slashBox(page)
    .locator('[role="option"][aria-selected="true"]')
    .evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
/** 空の本文に入って「/」の小窓を開く */
async function emptyThenSlash(page: Page) {
  await open(page, "empty");
  await body(page).click();
  await openSlash(page);
}

const ADDED = {
  "@tiptap/suggestion": "3.32.2",
  "@tiptap/extension-bubble-menu": "3.32.2",
  "@tiptap/extension-drag-handle": "3.32.2",
  "@tiptap/extension-drag-handle-react": "3.32.2",
  "@tiptap/extension-node-range": "3.32.2",
  "@tiptap/extension-collaboration": "3.32.2",
  "@tiptap/extensions": "3.32.2",
  "@tiptap/y-tiptap": "3.0.12",
  "@floating-ui/dom": "1.8.0",
  yjs: "13.6.33",
  "y-protocols": "1.0.7",
} as const;

test("K1452-PKG-001 足した部品：apps/web/package.json の dependencies に @tiptap/suggestion・extension-bubble-menu・extension-drag-handle・extension-drag-handle-react・extension-node-range・extension-collaboration・extensions が 3.32.2、peer の @tiptap/y-tiptap 3.0.12・@floating-ui/dom 1.8.0・yjs 13.6.33・y-protocols 1.0.7 が版の固定で在り、@tiptap/* はどれも 3.32.2（y-tiptap を除く）。どれも selected-stack.json の packages に在り、lockfile に同じ版が在る", () => {
  const pkg = JSON.parse(readFileSync(join(ROOT, "apps/web/package.json"), "utf8")) as {
    dependencies: Record<string, string>;
  };
  const deps = pkg.dependencies;
  for (const [n, v] of Object.entries(ADDED)) expect(deps[n], n).toBe(v);
  for (const [n, v] of Object.entries(deps))
    if (n.startsWith("@tiptap/") && n !== "@tiptap/y-tiptap") expect(v, n).toBe("3.32.2");
  const stack = JSON.parse(readFileSync(join(ROOT, "02_tech_stack/selected-stack.json"), "utf8")) as {
    packages: Record<string, unknown>;
  };
  const lock = readFileSync(join(ROOT, "pnpm-lock.yaml"), "utf8");
  for (const [n, v] of Object.entries(ADDED)) {
    expect(stack.packages[n], `selected-stack の ${n}`).toBeTruthy();
    expect(lock, `lockfile の ${n}@${v}`).toMatch(
      new RegExp(`^  '?${n.replace(/[/.]/g, "\\$&")}@${v.replace(/\./g, "\\.")}'?:`, "m"),
    );
  }
});

test("K1452-SRC-001 決めの改め：extensions.ts の頭の注に「「/」「#」「@」…は組まない（D-150.48）」は無く、「/」の小窓（D-128.201）を書き、「#」「@」・注意の枠を組まないことは残す", () => {
  const head = readFileSync(join(ROOT, "apps/web/features/F4/doc/editor/extensions.ts"), "utf8").split("\nimport")[0]!;
  expect(head).not.toMatch(/「\/」「#」「@」/);
  expect(head).toContain("D-128.201");
  expect(head).toMatch(/「#」「@」/);
});

test("K1452-UI-001 行の頭の「/」で開く：空の本文で「/」を打つと名前『部品を入れる』の小窓が開き、項目は 見出し 1・見出し 2・見出し 3・本文・箇条書き・番号つき・チェック・表・引用・コードの囲み・区切りの線・画像 の 12 個。最初の項目が選ばれた形（aria-selected）", async ({
  page,
}) => {
  await emptyThenSlash(page);
  expect(await options(page)).toEqual([...SLASH_NAMES]);
  expect(await selected(page)).toEqual(["見出し 1"]);
  await expect.poll(() => outText(page)).toBe("/");
});

test("K1452-UI-002 行の途中の「/」では開かない：「a/b」と打っても小窓は出ず、文書の字は「a/b」", async ({ page }) => {
  await open(page, "empty");
  await body(page).click();
  await page.keyboard.type("a/b");
  await expect.poll(() => outText(page)).toBe("a/b");
  await expect(slashBox(page)).toBeHidden();
});

test("K1452-UI-003 打った字で絞る：「/見」で 見出し 1・見出し 2・見出し 3 の 3 つだけ、「/表」で 表 だけ。当てはまらない「/zz」は項目 0 で「当てはまる部品はありません」と出て、Enter を押すと小窓が閉じ「/zz」は字のまま残る（改行は入らず段は 1 つ）", async ({
  page,
}) => {
  await emptyThenSlash(page);
  await page.keyboard.type("見");
  await expect.poll(() => options(page)).toEqual(["見出し 1", "見出し 2", "見出し 3"]);
  await page.keyboard.press("Backspace");
  await page.keyboard.type("表");
  await expect.poll(() => options(page)).toEqual(["表"]);
  await page.keyboard.press("Backspace");
  await page.keyboard.type("zz");
  await expect(slashBox(page)).toContainText(NO_HIT);
  expect(await options(page)).toEqual([]);
  await page.keyboard.press("Enter");
  await expect(slashBox(page)).toBeHidden();
  await expect.poll(() => outText(page)).toBe("/zz");
  expect(tops(await outDoc(page)), "0 件の Enter で改行は入らない").toEqual(["paragraph"]);
});

test("K1452-UI-004 ↑↓ と Enter：「/」の後 ↓ を 2 回で『見出し 3』が選ばれた形・↑ で『見出し 2』。Enter で小窓が閉じ、行は見出し（level 3）になり「/」は残らない", async ({
  page,
}) => {
  await emptyThenSlash(page);
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await expect.poll(() => selected(page)).toEqual(["見出し 3"]);
  await page.keyboard.press("ArrowUp");
  await expect.poll(() => selected(page)).toEqual(["見出し 2"]);
  await page.keyboard.press("Enter");
  await expect(slashBox(page)).toBeHidden();
  await expect.poll(async () => (await outDoc(page)).content?.[0]?.attrs?.["level"]).toBe(3);
  expect(tops(await outDoc(page))).toEqual(["heading"]);
  expect(await outText(page)).not.toContain("/");
});

const MADE: readonly [(typeof SLASH_NAMES)[number], string, Record<string, unknown>?][] = [
  ["見出し 1", "heading", { level: 2 }],
  ["見出し 2", "heading", { level: 3 }],
  ["見出し 3", "heading", { level: 4 }],
  ["箇条書き", "bulletList"],
  ["番号つき", "orderedList"],
  ["チェック", "taskList"],
  ["引用", "blockquote"],
  ["コードの囲み", "codeBlock"],
];
test("K1452-UI-005 項目を押す：空の本文で「/」から 見出し 1〜3（level 2・3・4）・箇条書き・番号つき・チェック・引用・コードの囲み を押すと、onChange に渡った文書の一番上がその種類になり、「/」は残らず、validateDoc を通る", async ({
  page,
}) => {
  for (const [name, type, attrs] of MADE) {
    await emptyThenSlash(page);
    await slashItem(page, name).click();
    await expect(slashBox(page)).toBeHidden();
    await expect.poll(async () => (await outDoc(page)).content?.[0]?.type, name).toBe(type);
    if (attrs) expect((await outDoc(page)).content?.[0]?.attrs, name).toMatchObject(attrs);
    expect(JSON.stringify(await outDoc(page)), name).not.toContain('"/"');
    await expect(page.getByTestId("doc-verdict"), name).toHaveText("ok");
  }
});

test("K1452-UI-006 表と区切りの線：「/」から『表』で 3 列・3 行（1 行目は tableHeader・ほかは tableCell）の表が入り、カーソルは表の 1 つ目のセル。『区切りの線』で horizontalRule が入り、その下に打てる段落がある", async ({
  page,
}) => {
  await emptyThenSlash(page);
  await slashItem(page, "表").click();
  await expect.poll(async () => find(await outDoc(page), (n) => n.type === "tableRow").length).toBe(3);
  const rows = find(await outDoc(page), (n) => n.type === "tableRow");
  expect(rows.map((r) => r.content?.length)).toEqual([3, 3, 3]);
  expect(rows[0]!.content!.every((c) => c.type === "tableHeader")).toBe(true);
  expect(rows[1]!.content!.every((c) => c.type === "tableCell")).toBe(true);
  await page.keyboard.type("項目");
  await expect
    .poll(async () => find(await outDoc(page), (n) => n.type === "tableHeader")[0]?.content?.[0]?.content?.[0]?.text)
    .toBe("項目");
  await emptyThenSlash(page);
  await slashItem(page, "区切りの線").click();
  await expect.poll(async () => tops(await outDoc(page))[0]).toBe("horizontalRule");
  await page.keyboard.type("下の字");
  await expect.poll(() => outText(page)).toContain("下の字");
  await expect(page.getByTestId("doc-verdict")).toHaveText("ok");
});

test("K1452-UI-007 字のある行の種類を変える：「先月の…」の行の頭で「/」→『見出し 1』を押すと、その行が字はそのまま見出し（level 2）になる。見出しの行の頭で「/」→『本文』を押すと段落に戻る", async ({
  page,
}) => {
  await open(page, "plain");
  await body(page).click();
  await page.keyboard.press("ControlOrMeta+Home");
  await pickBlock(page, "見出し 1");
  await expect.poll(async () => tops(await outDoc(page))).toEqual(["heading"]);
  expect(topTexts(await outDoc(page))).toEqual(["先月の請求書の見本を見て書式をそろえる。"]);
  await pickBlock(page, "本文");
  await expect.poll(async () => tops(await outDoc(page))).toEqual(["paragraph"]);
  expect(topTexts(await outDoc(page))).toEqual(["先月の請求書の見本を見て書式をそろえる。"]);
});

test("K1452-UI-008 Esc と外で閉じる：「/」の小窓で Esc を押すと閉じ、「/」は字のまま残って文書の種類は変わらない。もう一度開いて本文の外を押しても閉じる", async ({
  page,
}) => {
  await emptyThenSlash(page);
  await page.keyboard.press("Escape");
  await expect(slashBox(page)).toBeHidden();
  await expect.poll(() => outText(page)).toBe("/");
  expect(tops(await outDoc(page))).toEqual(["paragraph"]);
  await page.keyboard.press("Backspace");
  await openSlash(page);
  await page.getByTestId("doc-text").click();
  await expect(slashBox(page)).toBeHidden();
});

test("K1452-UI-009 置けない場所：引用の中の行の頭で「/」を打つと小窓は開くが、本文 のほかの 11 項目は押せない形（aria-disabled）で、選ばれた形は押せる『本文』。↓ を押しても『本文』のまま（押せない項目を飛ばす）。押せない『見出し 1』を押しても文書は押す前と同じで、小窓は開いたまま", async ({
  page,
}) => {
  await open(page, "full");
  await body(page).locator("blockquote p").click();
  await openSlash(page);
  for (const n of SLASH_NAMES) expect(await isOff(slashItem(page, n)), n).toBe(n !== "本文");
  await expect.poll(() => selected(page)).toEqual(["本文"]);
  await page.keyboard.press("ArrowDown");
  await expect.poll(() => selected(page)).toEqual(["本文"]);
  const before = await outDoc(page);
  await slashItem(page, "見出し 1").click({ force: true });
  await expect(slashBox(page)).toBeVisible();
  expect(await outDoc(page)).toEqual(before);
  await expect(page.getByTestId("doc-verdict")).toHaveText("ok");
});

test("K1452-UI-010 コードの囲みの中では開かない：コードの囲みの行の頭で「/」を打っても小窓は出ず、「/」はコードの字としてどれかの行の頭に入る", async ({
  page,
}) => {
  await open(page, "full");
  await body(page).locator("pre").click();
  await page.keyboard.press("Home");
  await page.keyboard.type("/");
  await expect(slashBox(page)).toBeHidden();
  await expect
    .poll(async () => find(await outDoc(page), (n) => n.type === "codeBlock")[0]?.content?.[0]?.text)
    .toMatch(/(^|\n)\//);
});

test("K1452-UI-011 画像は押せない形：『画像』は aria-disabled で title が「まだ使えません」。押しても小窓は開いたまま文書は変わらず、ファイルの選びも出ない", async ({
  page,
}) => {
  await emptyThenSlash(page);
  const img = slashItem(page, "画像");
  expect(await isOff(img)).toBe(true);
  await expect(img).toHaveAttribute("title", "まだ使えません");
  const before = await outDoc(page);
  let chooser = false;
  page.on("filechooser", () => (chooser = true));
  await img.click({ force: true });
  await expect(slashBox(page)).toBeVisible();
  expect(await outDoc(page)).toEqual(before);
  expect(chooser).toBe(false);
});

test("K1452-UI-012 幅 375：「/」の小窓は画面の中（左端 0 以上・右端 375 以下）で、項目の高さは 24px 以上。項目を押すと閉じる。頁の横のはみ出しは 0", async ({
  page,
}) => {
  await open(page, "empty", 375);
  await body(page).click();
  await openSlash(page);
  const box = (await slashBox(page).boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(375);
  expect((await slashItem(page, "見出し 1").boundingBox())!.height).toBeGreaterThanOrEqual(24);
  expect(await overflowX(page)).toBe(0);
  await slashItem(page, "チェック").click();
  await expect(slashBox(page)).toBeHidden();
  await expect.poll(async () => tops(await outDoc(page))).toEqual(["taskList"]);
});

test("K1452-UI-015 字のある行の頭で『区切りの線』『表』：「先月の…」の行の頭で「/」→『区切りの線』を押すと、行の字はそのまま（「/」は消える）でその下に horizontalRule が入る。同じく『表』を押すと行の下に 3 × 3 の表が入る", async ({
  page,
}) => {
  const TEXT = "先月の請求書の見本を見て書式をそろえる。";
  await open(page, "plain");
  await body(page).click();
  await page.keyboard.press("ControlOrMeta+Home");
  await pickBlock(page, "区切りの線");
  await expect.poll(async () => tops(await outDoc(page)).slice(0, 2)).toEqual(["paragraph", "horizontalRule"]);
  expect(topTexts(await outDoc(page))[0]).toBe(TEXT);
  await open(page, "plain");
  await body(page).click();
  await page.keyboard.press("ControlOrMeta+Home");
  await pickBlock(page, "表");
  await expect.poll(async () => tops(await outDoc(page)).slice(0, 2)).toEqual(["paragraph", "table"]);
  expect(topTexts(await outDoc(page))[0]).toBe(TEXT);
  await expect(page.getByTestId("doc-verdict")).toHaveText("ok");
});

test("K1452-UI-016 日本語の変換中：「/」の後に「みだし」を変換中の間は項目を絞り直さず 12 個のまま。確定して「見出し」が入ると 見出し 1・2・3 に絞られ、確定で小窓は閉じず項目も選ばれない（一番上の段は段落のまま）", async ({
  page,
}) => {
  await emptyThenSlash(page);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.imeSetComposition", { text: "みだし", selectionStart: 3, selectionEnd: 3 });
  await expect(body(page)).toContainText("みだし");
  expect(await options(page)).toEqual([...SLASH_NAMES]);
  await cdp.send("Input.insertText", { text: "見出し" });
  await expect.poll(() => options(page)).toEqual(["見出し 1", "見出し 2", "見出し 3"]);
  await expect(slashBox(page)).toBeVisible();
  expect(tops(await outDoc(page))).toEqual(["paragraph"]);
});

test("K1452-UI-017 空の行を置き換える：2 つ目の空の行で『コードの囲み』『区切りの線』『表』を選ぶと、その空の行が部品に替わり、部品の前に空の段落が残らない（一番上の段は 段落「上」→ 部品）", async ({
  page,
}) => {
  for (const [name, type] of [
    ["コードの囲み", "codeBlock"],
    ["区切りの線", "horizontalRule"],
    ["表", "table"],
  ] as const) {
    await open(page, "empty");
    await body(page).click();
    await page.keyboard.type("上");
    await page.keyboard.press("Enter");
    await pickBlock(page, name);
    await expect.poll(async () => tops(await outDoc(page)).slice(0, 2), name).toEqual(["paragraph", type]);
    expect(topTexts(await outDoc(page))[0], name).toBe("上");
  }
});

test("K1452-UI-013 人が確かめる：「/」の小窓の見た目（白い面・影・項目の印と説明の 2 段）が正の絵 v104-notion-slash・v104-notion-side-slash（幅 1440・375）と同じ作法で、打っている行の下に出る。ここでは小窓の上端が打っている行の下端より下にあることだけを見る", async ({
  page,
}) => {
  await emptyThenSlash(page);
  const line = (await body(page).locator("p").first().boundingBox())!;
  const box = (await slashBox(page).boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(line.y + line.height - 1);
});

/** 小窓の箱と、見出しの次の 1 つ目の項目の印（絵は項目 8 つで本物は 12 なので、数の同じ物だけを比べる） */
const SLASH_PAIRS: FidelityPair[] = [
  {
    name: "box",
    role: "box",
    canvas: ".k-slash",
    app: ".k-slash",
    props: ["background-color", "border-top-left-radius", "box-shadow", "padding-top"],
  },
  {
    name: "head",
    role: "head",
    canvas: ".k-slash-head",
    app: ".k-slash-head",
    props: ["font-size", "color"],
  },
  {
    name: "icon",
    role: "icon",
    canvas: ".k-slash-head + .k-slash-item .k-slash-icon",
    app: ".k-slash-head + .k-slash-item .k-slash-icon",
    props: ["width", "height", "border-top-left-radius"],
  },
];
for (const id of ["v104-notion-slash", "v104-notion-side-slash"] as const) {
  test(`K1452-UI-014 下絵との突き合わせ（${id}）：幅 375・1440 で「/」の小窓の面の色・角丸・影・内側の余白・頭の字・1 つ目の項目の印の大きさが下絵と同じ値`, async ({
    browser,
  }) => {
    for (const w of [375, 1440]) {
      const { rows, bad } = await matchMock(
        browser,
        id,
        w,
        async (page) => {
          await open(page, "empty", w);
          await body(page).click();
          await openSlash(page);
        },
        { base: "/dev/mock/v104-notion", pairs: SLASH_PAIRS },
      );
      expect(rows.length, `${id} 幅 ${w}：比べた値が 0 件`).toBeGreaterThan(0);
      expect(bad, bad.join("\n")).toEqual([]);
    }
  });
}
