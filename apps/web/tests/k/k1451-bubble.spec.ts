// K-1451「本文の字の道具を、字を選んだときに浮く帯に（固定の帯を外す）」の試験（実 Chrome・実装より先に積む）。
//   的：開発用の置き場 /dev/mock/f4v2-editor/f4v2-editor-tools（本物の編集の部品・doc-json に onChange に渡った文書の木）。
//   見ること：固定の帯が無い・字を選ぶと浮く帯が出て道具の並びが決めたとおり・押すと印が付いて onChange に渡る・Esc／外／選びを外すと消える・
//     キーボード（Alt+F10）で届く・寄せ・リンク・色の小さな画面は帯の中・表の中は『表』が付く・幅 375 で画面の中。
//   正の絵は v104-notion-bubble・v104-notion-center-bubble（今の道具を全部残した 13 個。下絵も同じ並び・D-128.207・answer=05455cb71c77）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import type { FidelityPair } from "../../../../scripts/ci/fidelity_compare.mjs";
import { matchMock } from "./stage2-match";
import {
  ALIGN_NAMES,
  BUBBLE_NAMES,
  body,
  bubble,
  bubbleTool,
  find,
  hasMark,
  isOff,
  openEditor,
  outDoc,
  outText,
  overflowX,
  pickAlign,
  selectAllBody,
  selectHead,
} from "./doc-tools-kit";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../../../..");
const src = (f: string) => readFileSync(join(ROOT, f), "utf8");
const ST = "f4v2-editor-tools";
const open = (page: Page, doc: string, width = 1440, mode = "edit") => openEditor(page, ST, doc, width, mode);
/** 選んでいる字（画面の選び） */
const picked = (page: Page) => page.evaluate(() => window.getSelection()?.toString() ?? "");
const names = (page: Page) =>
  bubble(page)
    .getByRole("button")
    .evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));

test("K1451-SRC-001 固定の帯を出さない：編集の部品のファイル（features/F4/doc/editor の .tsx）に名前『本文の道具』の帯が無く、doc-editor-live.tsx は @tiptap/react/menus の BubbleMenu を使い、読み込みの間の枠（doc-editor.tsx）は下絵の DocBar を読まない", () => {
  const live = src("apps/web/features/F4/doc/editor/doc-editor-live.tsx");
  expect(live).toMatch(/from\s+["']@tiptap\/react\/menus["']/);
  expect(live).toMatch(/BubbleMenu/);
  for (const f of ["doc-editor-live.tsx", "doc-bar-live.tsx", "doc-editor.tsx"])
    expect(src(`apps/web/features/F4/doc/editor/${f}`), f).not.toContain("本文の道具");
  expect(src("apps/web/features/F4/doc/editor/doc-editor.tsx")).not.toMatch(/\bDocBar\b/);
});

test("K1451-UI-001 固定の帯が無い：幅 1440 と 375 で本文を開くと、名前『本文の道具』の帯は 0 個。字を選ぶ前は浮く帯（『選んだ字の道具』）も見えず、本文は打てる", async ({
  page,
}) => {
  for (const w of [1440, 375]) {
    await open(page, "plain", w);
    await expect(body(page)).toHaveAttribute("contenteditable", "true");
    await expect(page.getByRole("toolbar", { name: "本文の道具", exact: true })).toHaveCount(0);
    await body(page).click();
    await expect(bubble(page), `幅 ${w}`).toBeHidden();
  }
});

test("K1451-UI-002 字を選ぶと浮く：頭の 2 字「先月」を選ぶと、浮く帯が選んだ字の上に出て、道具は 太字・斜体・下線・取り消し線・行の中のコード・リンク・文字の色・背景の色・上付き・下付き・寄せ・戻す・やり直す の 13 個（『表』は無い）", async ({
  page,
}) => {
  await open(page, "plain");
  await selectHead(page, 2);
  expect(await picked(page)).toBe("先月");
  expect(await names(page)).toEqual([...BUBBLE_NAMES]);
  const bar = (await bubble(page).boundingBox())!;
  const sel = await page.evaluate(() => {
    const r = window.getSelection()!.getRangeAt(0).getBoundingClientRect();
    return { top: r.top, bottom: r.bottom };
  });
  expect(bar.y + bar.height, "帯の下端は選んだ字の上端より上").toBeLessThanOrEqual(sel.top);
  for (const n of ["太字", "斜体", "下線", "取り消し線", "行の中のコード", "リンク", "寄せ"])
    expect(await isOff(bubbleTool(page, n)), n).toBe(false);
});

test("K1451-UI-003 道具を押すと印が付く：「先月」を選んで『太字』を押すと、onChange に渡った文書の木で「先月」だけに bold が付き、『太字』は aria-pressed が true・帯は出たまま。もう一度押すと bold が外れ false。素の文字は変わらない", async ({
  page,
}) => {
  await open(page, "plain");
  await selectHead(page, 2);
  await bubbleTool(page, "太字").click();
  await expect.poll(async () => hasMark(await outDoc(page), "bold", "先月")).toBe(true);
  expect(find(await outDoc(page), (n) => n.type === "text" && !!n.marks?.length).map((n) => n.text)).toEqual(["先月"]);
  await expect(bubbleTool(page, "太字")).toHaveAttribute("aria-pressed", "true");
  await expect(bubble(page)).toBeVisible();
  await bubbleTool(page, "太字").click();
  await expect.poll(async () => hasMark(await outDoc(page), "bold")).toBe(false);
  await expect(bubbleTool(page, "太字")).toHaveAttribute("aria-pressed", "false");
  expect(await outText(page)).toBe("先月の請求書の見本を見て書式をそろえる。");
});

test("K1451-UI-004 Esc で消える：帯が出ている間に本文で Esc を押すと帯が消え、選んだ字「先月」は選んだまま、文書は変わらない", async ({
  page,
}) => {
  await open(page, "plain");
  const before = await outDoc(page);
  await selectHead(page, 2);
  await page.keyboard.press("Escape");
  await expect(bubble(page)).toBeHidden();
  expect(await picked(page)).toBe("先月");
  expect(await outDoc(page)).toEqual(before);
});

test("K1451-UI-005 外を押すと消える：帯が出ている間に本文の外（部品の出す文書の欄）を押すと帯が消える。もう一度字を選ぶとまた出る", async ({
  page,
}) => {
  await open(page, "plain");
  await selectHead(page, 2);
  await page.getByTestId("doc-text").click();
  await expect(bubble(page)).toBeHidden();
  await selectHead(page, 3);
  await expect(bubble(page)).toBeVisible();
});

test("K1451-UI-006 選びを外すと消える：「先月」を選んで → を押す（選びが 1 点になる）と帯が消える。選んだ字に字を打って置き換えたときも消え、打った字が文書に入る", async ({
  page,
}) => {
  await open(page, "plain");
  await selectHead(page, 2);
  await page.keyboard.press("ArrowRight");
  await expect(bubble(page)).toBeHidden();
  await selectHead(page, 2);
  await page.keyboard.type("今月");
  await expect(bubble(page)).toBeHidden();
  await expect.poll(() => outText(page)).toBe("今月の請求書の見本を見て書式をそろえる。");
});

test("K1451-UI-007 キーボードだけ：字を選んで Alt+F10 を押すと帯の『太字』に焦点が移り（輪郭が見える）、→ で『斜体』・Enter で italic が付く。帯で Esc を押すと焦点は本文に戻り、選んだ字はそのまま。もう一度 Alt+F10 で最後にいた『斜体』に焦点", async ({
  page,
}) => {
  await open(page, "plain");
  await selectHead(page, 2);
  await page.keyboard.press("Alt+F10");
  await expect(bubbleTool(page, "太字")).toBeFocused();
  expect(await bubbleTool(page, "太字").evaluate((e) => getComputedStyle(e).outlineStyle)).not.toBe("none");
  await page.keyboard.press("ArrowRight");
  await expect(bubbleTool(page, "斜体")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect.poll(async () => hasMark(await outDoc(page), "italic", "先月")).toBe(true);
  await page.keyboard.press("Escape");
  await expect(body(page)).toBeFocused();
  expect(await picked(page)).toBe("先月");
  await page.keyboard.press("Alt+F10");
  await expect(bubbleTool(page, "斜体"), "2 回目は最後にいた道具").toBeFocused();
});

test("K1451-UI-008 寄せ：『寄せ』を押すと名前『寄せ』のメニューが開き、項目は 左寄せ・中央・右寄せ・両端（ひとつだけ選ぶ形）。『中央』を選ぶと段落の textAlign が center になり、見た目の text-align も center。マウスで選んだ後の焦点は本文", async ({
  page,
}) => {
  await open(page, "plain");
  await selectHead(page, 2);
  await bubbleTool(page, "寄せ").click();
  const menu = page.getByRole("menu", { name: "寄せ", exact: true });
  await expect(menu).toBeVisible();
  expect(await menu.getByRole("menuitemradio").evaluateAll((els) => els.map((e) => e.textContent?.trim()))).toEqual([
    ...ALIGN_NAMES,
  ]);
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await selectHead(page, 2);
  await pickAlign(page, "中央");
  await expect.poll(async () => (await outDoc(page)).content?.[0]?.attrs?.["textAlign"]).toBe("center");
  expect(
    await body(page)
      .locator("p")
      .first()
      .evaluate((e) => getComputedStyle(e).textAlign),
  ).toBe("center");
  await expect(body(page), "マウスで選んだ後の焦点は本文").toBeFocused();
});

test("K1451-UI-009 リンクは帯の中で：「先月」を選んで『リンク』を押すと小さな入力『リンク』が開き、入力に打つ間も帯は出たまま。https のリンクを『付ける』と「先月」に link（href）が付き、小さな入力が閉じて焦点は帯の『リンク』。もう一度開いて Esc でも閉じて『リンク』に焦点", async ({
  page,
}) => {
  await open(page, "plain");
  await selectHead(page, 2);
  await bubbleTool(page, "リンク").click();
  const dlg = page.getByRole("dialog", { name: "リンク", exact: true });
  const input = dlg.getByRole("textbox", { name: "リンク先", exact: true });
  await input.fill("https://example.com/a");
  await expect(bubble(page)).toBeVisible();
  await dlg.getByRole("button", { name: "付ける", exact: true }).click();
  await expect
    .poll(
      async () =>
        find(
          await outDoc(page),
          (n) =>
            n.text === "先月" &&
            !!n.marks?.some((m) => m.type === "link" && m.attrs?.["href"] === "https://example.com/a"),
        ).length,
    )
    .toBe(1);
  await expect(dlg).toBeHidden();
  await expect(bubbleTool(page, "リンク"), "付けた後の焦点は帯の『リンク』").toBeFocused();
  await bubbleTool(page, "リンク").click();
  await expect(dlg).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dlg).toBeHidden();
  await expect(bubbleTool(page, "リンク"), "Esc で閉じた後の焦点は帯の『リンク』").toBeFocused();
});

test("K1451-UI-010 色は帯の中で：「先月」を選んで『文字の色』を押すと小さな画面『文字の色』が開き、帯は出たまま。『赤』を押すと「先月」に color（#dc2626）が付く。『背景の色』の『黄』で highlight（#fde68a）が付く", async ({
  page,
}) => {
  await open(page, "plain");
  await selectHead(page, 2);
  await bubbleTool(page, "文字の色").click();
  await expect(page.getByRole("dialog", { name: "文字の色", exact: true })).toBeVisible();
  await expect(bubble(page)).toBeVisible();
  await page
    .getByRole("dialog", { name: "文字の色", exact: true })
    .getByRole("button", { name: "赤", exact: true })
    .click();
  const colorOf = async (mark: string) =>
    find(await outDoc(page), (n) => n.text === "先月")[0]?.marks?.find((m) => m.type === mark)?.attrs?.["color"];
  await expect.poll(() => colorOf("color")).toBe("#dc2626");
  await selectHead(page, 2);
  await bubbleTool(page, "背景の色").click();
  await page
    .getByRole("dialog", { name: "背景の色", exact: true })
    .getByRole("button", { name: "黄", exact: true })
    .click();
  await expect.poll(() => colorOf("highlight")).toBe("#fde68a");
});

test("K1451-UI-011 表の中：表のセルを押す（字を選ばない）と帯が出て、最後に『表』が付く。『表』→『行を下に足す』で表の行が 1 つ増える。表の外で字を選んだ帯には『表』が無い", async ({
  page,
}) => {
  await open(page, "full");
  const rowsOf = async () => find(await outDoc(page), (n) => n.type === "tableRow").length;
  const before = await rowsOf();
  await body(page).locator("td").first().click();
  await expect(bubble(page)).toBeVisible();
  expect(await names(page)).toEqual([...BUBBLE_NAMES, "表"]);
  await bubbleTool(page, "表").click();
  await page
    .getByRole("menu", { name: "表", exact: true })
    .getByRole("menuitem", { name: "行を下に足す", exact: true })
    .click();
  await expect.poll(rowsOf).toBe(before + 1);
  await selectHead(page, 2);
  await expect(bubbleTool(page, "表")).toHaveCount(0);
});

test("K1451-UI-012 置けない場所：コードの囲みの中の字を選ぶと帯は出るが、『太字』『文字の色』『寄せ』は押せない形（aria-disabled）。押しても文書は変わらない", async ({
  page,
}) => {
  await open(page, "full");
  const before = await outDoc(page);
  await body(page).locator("pre").click();
  await page.keyboard.press("Home");
  await page.keyboard.press("Shift+End");
  await expect(bubble(page)).toBeVisible();
  for (const n of ["太字", "文字の色", "寄せ"]) expect(await isOff(bubbleTool(page, n)), n).toBe(true);
  await bubbleTool(page, "太字").click({ force: true });
  expect(await outDoc(page)).toEqual(before);
});

test("K1451-UI-013 読む形では出ない：?mode=read で字を選んでも浮く帯は出ない（読む形に道具は無い）", async ({
  page,
}) => {
  await open(page, "calm", 1440, "read");
  const read = page.getByTestId("doc-read");
  await expect(read).toBeVisible();
  await read.locator("p").first().dblclick();
  await expect(bubble(page)).toBeHidden();
});

test("K1451-UI-014 幅 375：本文の全部を ⌘A（全部の選び・AllSelection）で選ぶと浮く帯は画面の中（左端 0 以上・右端 375 以下・折り返してよい）で、13 個の道具は全部画面の中に見え、押す的の高さは 24px 以上。頁の横のはみ出しは 0", async ({
  page,
}) => {
  await open(page, "full", 375);
  await selectAllBody(page);
  const bar = (await bubble(page).boundingBox())!;
  expect(bar.x).toBeGreaterThanOrEqual(0);
  expect(bar.x + bar.width).toBeLessThanOrEqual(375);
  for (const n of BUBBLE_NAMES) {
    const b = (await bubbleTool(page, n).boundingBox())!;
    expect(b.x, n).toBeGreaterThanOrEqual(0);
    expect(b.x + b.width, n).toBeLessThanOrEqual(375);
    expect(b.height, n).toBeGreaterThanOrEqual(24);
  }
  expect(await overflowX(page)).toBe(0);
});

test("K1451-UI-017 字を選ばずに Alt+F10：カーソルだけ（表の外）で Alt+F10 を押すと、カーソルの所に浮く帯が出て『太字』に焦点が移る（戻す・やり直すにもキーボードで届く）。帯で Esc を押すと焦点は本文に戻り、帯は消える", async ({
  page,
}) => {
  await open(page, "plain");
  await body(page).click();
  await page.keyboard.press("End");
  await expect(bubble(page)).toBeHidden();
  await page.keyboard.press("Alt+F10");
  await expect(bubble(page)).toBeVisible();
  await expect(bubbleTool(page, "太字")).toBeFocused();
  await page.keyboard.press("End");
  await expect(bubbleTool(page, "やり直す")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(body(page)).toBeFocused();
  await expect(bubble(page)).toBeHidden();
});

test("K1451-UI-018 日本語の変換中は出さない：「先月」を選んで帯が出た後に変換を始める（「こん」）と帯が消え、確定して「今月」が入っても帯は出ない（選びは 1 点）。確定の後に字を選ぶとまた出る", async ({
  page,
}) => {
  await open(page, "plain");
  await selectHead(page, 2);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.imeSetComposition", { text: "こん", selectionStart: 2, selectionEnd: 2 });
  await expect(body(page)).toContainText("こん");
  await expect(bubble(page)).toBeHidden();
  await cdp.send("Input.insertText", { text: "今月" });
  await expect.poll(() => outText(page)).toBe("今月の請求書の見本を見て書式をそろえる。");
  await expect(bubble(page)).toBeHidden();
  await selectHead(page, 2);
  await expect(bubble(page)).toBeVisible();
});

test("K1451-UI-019 上に場所が無ければ下：幅 375 で本文の段落「支払期日は 12/15」を画面の一番上まで送ってからその行の字を全部選ぶと、帯の上端は選んだ字の下端以上（字の下に出る）で、画面の中", async ({
  page,
}) => {
  await open(page, "full", 375);
  const line = body(page).locator("p", { hasText: "支払期日は 12/15" }).first();
  await line.evaluate((e) => {
    e.scrollIntoView({ block: "start" });
  });
  const top = await line.evaluate((e) => e.getBoundingClientRect().top);
  expect(top, "行が画面の一番上の近くに在る（前提）").toBeLessThan(60);
  // 押すと外枠の上の帯に重なることがあるので、焦点を移して（送らずに）その行の字を画面の選びで選ぶ
  await line.evaluate((e) => {
    const root = e.closest('[contenteditable="true"]') as HTMLElement;
    root.focus({ preventScroll: true });
    const r = document.createRange();
    r.selectNodeContents(e);
    const sel = window.getSelection()!;
    sel.removeAllRanges();
    sel.addRange(r);
  });
  await expect(bubble(page)).toBeVisible();
  const bar = (await bubble(page).boundingBox())!;
  const sel = await page.evaluate(() => window.getSelection()!.getRangeAt(0).getBoundingClientRect().bottom);
  expect(bar.y).toBeGreaterThanOrEqual(sel - 1);
  expect(bar.y).toBeGreaterThanOrEqual(0);
});

test("K1451-UI-015 人が確かめる：浮く帯の見た目（白い面・影・角丸・道具の印の形）が正の絵 v104-notion-bubble・v104-notion-center-bubble（幅 1440・375）と同じ作法で、選んだ字に重ならない。ここでは帯の面の色が本文の地と違い、影があることだけを見る", async ({
  page,
}) => {
  await open(page, "plain");
  await selectHead(page, 2);
  const [bg, shadow] = await bubble(page).evaluate((e) => [
    getComputedStyle(e).backgroundColor,
    getComputedStyle(e).boxShadow,
  ]);
  expect(bg).not.toBe("rgba(0, 0, 0, 0)");
  expect(shadow).not.toBe("none");
});

/** 浮く帯の箱と、押していない道具 1 つ（斜体）。絵の帯は道具 7 つで本物は 13 なので、数の同じ物だけを比べる */
const BUBBLE_PAIRS: FidelityPair[] = [
  {
    name: "bubble",
    role: "bubble",
    canvas: ".k-bubble",
    app: ".k-bubble",
    props: ["background-color", "border-top-left-radius", "box-shadow", "padding-top"],
  },
  {
    name: "btn",
    role: "btn",
    canvas: '.k-bubble-btn[aria-label="斜体"]',
    app: '.k-bubble-btn[aria-label="斜体"]',
    props: ["height", "min-width", "border-top-left-radius", "color", "background-color"],
  },
];
for (const id of ["v104-notion-bubble", "v104-notion-center-bubble"] as const) {
  test(`K1451-UI-016 下絵との突き合わせ（${id}）：幅 375・1440 で浮く帯の面の色・角丸・影・内側の余白と、押していない道具（斜体）の高さ・幅・角丸・字の色が下絵と同じ値`, async ({
    browser,
  }) => {
    for (const w of [375, 1440]) {
      const { rows, bad } = await matchMock(
        browser,
        id,
        w,
        async (page) => {
          await open(page, "plain", w);
          await selectHead(page, 2);
        },
        { base: "/dev/mock/v104-notion", pairs: BUBBLE_PAIRS },
      );
      expect(rows.length, `${id} 幅 ${w}：比べた値が 0 件`).toBeGreaterThan(0);
      expect(bad, bad.join("\n")).toEqual([]);
    }
  });
}
