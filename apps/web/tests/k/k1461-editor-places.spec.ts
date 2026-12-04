// K-1461「本文の編集の部品を使うほかの所でも、固定の道具の帯が無くなった後に、浮く帯と「/」の小窓で同じ道具に届く」の試験（実 Chrome）。
//   行 ID は 11_tickets/K-1461.md の行の表（K1461-MK-001・K1461-UI-001〜009）。
//   所は 4 つ：詳細の本文を直す（features/F4/body-edit/body-edit-slot.tsx・口は body-edit-mock.ts で差し替え）・ナレッジを書く（/dev/mock/f9/kn-write・PageEdit）・
//   種別の本文のひな形（/dev/mock/f9/set-kinds・features/F9/settings/views.tsx・置き場では欄の名前は「本文」）・運営のひな形の項目の小窓（/dev/k/choice-ops?part=kind・features/F12/ops2/template-item-dialog.tsx）。
//   作る画面は K-1460 の試験が見る。浮く帯（toolbar「選んだ字の道具」）は K-1451、「/」の小窓（listbox「部品を入れる」）は K-1452 の名前どおり。固定の待ちは使わない。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { bodyServer, editor, finishBtn, frame, mockBodyEdit, readBody, startEdit } from "./body-edit-mock";
import { ROOT, guard, openState, overflowX } from "./f9-mock-kit";

/** 下絵 v104-notion-bubble・v104-notion-slash に描いてある道具（どの所でもこれ以上に届く） */
const BUBBLE_MIN = ["太字", "斜体", "下線", "取り消し線", "行の中のコード", "リンク", "文字の色"];
const SLASH_MIN = ["見出し", "チェック", "表", "引用", "コード"];

interface Place {
  /** 行の表の行 ID（字で持つ・F1） */
  id: string;
  name: string;
  open: (page: Page, width?: number) => Promise<Locator>;
}
const PLACES: readonly Place[] = [
  {
    id: "K1461-UI-001",
    name: "詳細の本文を直す",
    open: async (page, width = 1440) => {
      await mockBodyEdit(page, bodyServer());
      await startEdit(page, width);
      return editor(page);
    },
  },
  {
    id: "K1461-UI-002",
    name: "ナレッジを書く",
    open: async (page, width = 1440) => {
      await guard(page);
      await openState(page, "kn-write", width);
      return page.getByRole("textbox", { name: "本文", exact: true });
    },
  },
  {
    id: "K1461-UI-003",
    name: "種別の本文のひな形",
    open: async (page, width = 1440) => {
      await guard(page);
      await openState(page, "set-kinds", width);
      // 置き場は live を渡さないので、ひな形の欄は既定の名前「本文」（頁に本文の欄は 1 つ。本番の設定の画面の「本文のひな形」は K-707 の行）
      return page.getByRole("textbox", { name: "本文", exact: true });
    },
  },
  {
    id: "K1461-UI-004",
    name: "運営のひな形の項目の小窓",
    open: async (page, width = 1440) => {
      await page.setViewportSize({ width, height: width === 375 ? 812 : 900 });
      const res = await page.goto("/dev/k/choice-ops?part=kind");
      expect(res?.status()).toBe(200);
      return page.getByRole("dialog").getByRole("textbox", { name: "本文のひな形の中身", exact: true });
    },
  },
];

const bubble = (page: Page) => page.getByRole("toolbar", { name: "選んだ字の道具", exact: true });
const slash = (page: Page) => page.getByRole("listbox", { name: "部品を入れる", exact: true });
const namesOf = (l: Locator, role: "button" | "option") =>
  l
    .getByRole(role)
    .evaluateAll((els) =>
      els.map((e) => (e.getAttribute("aria-label") ?? e.querySelector("b")?.textContent ?? e.textContent ?? "").trim()),
    );

/** 本文の終わりに行を足して字を選び、浮く帯の道具の名前を読む。次に空の行で「/」を打ち、小窓の部品の名前を読む（Esc で閉じる） */
async function reach(page: Page, box: Locator): Promise<{ bubble: string[]; slash: string[] }> {
  await expect(box).toBeVisible();
  await box.click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.press("Enter");
  await page.keyboard.type("選ぶ字");
  await page.keyboard.press("Shift+Home");
  await expect(bubble(page)).toBeVisible();
  const b = await namesOf(bubble(page), "button");
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await page.keyboard.type("/");
  await expect(slash(page)).toBeVisible();
  const s = await namesOf(slash(page), "option");
  await page.keyboard.press("Escape");
  await expect(slash(page)).toHaveCount(0);
  // Esc は打った「/」を残す（K-1452）。消して空の行に戻す（行の頭でだけ小窓が開く）
  await page.keyboard.press("Backspace");
  return { bubble: b, slash: s };
}

test('K1461-MK-001 4 つの所は本文の編集を 1 つの部品（features/F4/doc/editor の DocEditor）から読み、自分で道具の帯を持たない：DocBar・DocBarLive・BAR_GROUPS・TOOL_NAMES・「本文の道具」・role="toolbar" の字が無い', () => {
  const files = [
    "apps/web/features/F4/body-edit/body-edit-slot.tsx",
    "apps/web/features/F9/knowledge/page-views.tsx",
    "apps/web/features/F9/settings/views.tsx",
    "apps/web/features/F12/ops2/template-item-dialog.tsx",
  ];
  const bad: string[] = [];
  for (const f of files) {
    // 注（// …）は読まない（page-views.tsx の Tab の順の注などは帯の有無と関係が無い・k571-detail-body.spec.ts の src() と同じ）
    const src = readFileSync(join(ROOT, f), "utf8").replace(/\/\/[^\n]*/g, "");
    if (!/from "@\/features\/F4\/doc\/editor"/.test(src)) bad.push(`${f}：DocEditor を読まない`);
    for (const word of ["DocBar", "BAR_GROUPS", "TOOL_NAMES", "本文の道具", 'role="toolbar"'])
      if (src.includes(word)) bad.push(`${f}：${word}`);
  }
  expect(bad).toEqual([]);
});

for (const place of PLACES) {
  test(`${place.id} ${place.name}：固定の道具の帯（toolbar「本文の道具」）は 0。字を選ぶと浮く帯に ${BUBBLE_MIN.join("・")}、空の行の頭で「/」を打つと小窓に ${SLASH_MIN.join("・")} が出る。小窓で「チェック」を選ぶとチェックの並びが入る`, async ({
    page,
  }) => {
    const box = await place.open(page);
    await expect(page.getByRole("toolbar", { name: "本文の道具", exact: true })).toHaveCount(0);
    const got = await reach(page, box);
    for (const n of BUBBLE_MIN) expect(got.bubble, `浮く帯に「${n}」`).toContain(n);
    for (const n of SLASH_MIN) expect(got.slash.join("|"), `小窓に「${n}」`).toContain(n);
    await page.keyboard.type("/");
    await slash(page)
      .getByRole("option", { name: /チェック/ })
      .click();
    await expect(box.locator('ul[data-type="taskList"]').first()).toBeVisible();
  });
}

test("K1461-UI-005 同じ道具：4 つの所の浮く帯の道具の名前の並びと、「/」の小窓の部品の名前の並びが、どれも詳細の本文を直すときと同じ（所ごとに道具を絞らない・D-150.61）", async ({
  browser,
}) => {
  const seen: { name: string; bubble: string[]; slash: string[] }[] = [];
  for (const place of PLACES) {
    const page = await (await browser.newContext()).newPage();
    seen.push({ name: place.name, ...(await reach(page, await place.open(page))) });
    await page.context().close();
  }
  const [first, ...rest] = seen;
  expect(first!.bubble.length).toBeGreaterThan(0);
  expect(first!.slash.length).toBeGreaterThan(0);
  for (const s of rest) {
    expect(s.bubble, `${s.name} の浮く帯`).toEqual(first!.bubble);
    expect(s.slash, `${s.name} の「/」の小窓`).toEqual(first!.slash);
  }
});

test("K1461-UI-006 キーボード（詳細の本文を直す）：⌘B（Ctrl+B）で太字になり書き終えると doc に bold の印。浮く帯は Esc で閉じ、焦点は本文に残る。「/」の小窓は ↓ と Enter で選べる", async ({
  page,
}) => {
  const s = bodyServer();
  await mockBodyEdit(page, s);
  await startEdit(page);
  await editor(page).click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.press("Enter");
  await page.keyboard.press("ControlOrMeta+b");
  await page.keyboard.type("太い字");
  await page.keyboard.press("ControlOrMeta+b");
  await page.keyboard.press("Shift+Home");
  await expect(bubble(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(bubble(page)).toHaveCount(0);
  await expect(editor(page)).toBeFocused();
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await page.keyboard.type("/チェ");
  await expect(slash(page)).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(slash(page)).toHaveCount(0);
  await page.keyboard.type("控えを残す");
  await finishBtn(page).click();
  await expect(frame(page)).toHaveCount(0);
  await expect.poll(() => JSON.stringify(s.calls[0]?.doc ?? null)).toContain('"type":"bold"');
  await expect.poll(() => JSON.stringify(s.calls[0]?.doc ?? null)).toContain('"type":"taskList"');
  await expect(readBody(page).locator("b, strong", { hasText: "太い字" })).toBeVisible();
});

test("K1461-UI-007 幅 375：4 つの所で、字を選んで出た浮く帯と「/」の小窓が画面の中（左右にはみ出さない）・頁の横溢れ 0", async ({
  browser,
}) => {
  const bad: string[] = [];
  for (const place of PLACES) {
    const page = await (await browser.newContext({ hasTouch: false })).newPage();
    const box = await place.open(page, 375);
    await box.click();
    await page.keyboard.press("ControlOrMeta+End");
    await page.keyboard.press("Enter");
    await page.keyboard.type("選ぶ字の長い行 ".repeat(3));
    await page.keyboard.press("Shift+Home");
    await expect(bubble(page)).toBeVisible();
    const b = (await bubble(page).boundingBox())!;
    if (b.x < 0 || b.x + b.width > 375)
      bad.push(`${place.name}：浮く帯 ${Math.round(b.x)}〜${Math.round(b.x + b.width)}`);
    await page.keyboard.press("End");
    await page.keyboard.press("Enter");
    await page.keyboard.type("/");
    await expect(slash(page)).toBeVisible();
    const s = (await slash(page).boundingBox())!;
    if (s.x < 0 || s.x + s.width > 375)
      bad.push(`${place.name}：小窓 ${Math.round(s.x)}〜${Math.round(s.x + s.width)}`);
    const o = await overflowX(page);
    if (o > 0) bad.push(`${place.name}：横溢れ ${o}px`);
    await page.context().close();
  }
  expect(bad).toEqual([]);
});

test("K1461-UI-008 小窓の上（運営のひな形の項目の小窓）：浮く帯と「/」の小窓は小窓の裏に隠れない（帯の真ん中の点と小窓の 1 つ目の部品の真ん中の点で、いちばん上の要素がそれぞれの中）", async ({
  page,
}) => {
  const box = await PLACES[3]!.open(page);
  await box.click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.press("Enter");
  await page.keyboard.type("選ぶ字");
  await page.keyboard.press("Shift+Home");
  await expect(bubble(page)).toBeVisible();
  const onTop = (l: Locator) =>
    l.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return hit !== null && el.contains(hit);
    });
  expect(await onTop(bubble(page))).toBe(true);
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await page.keyboard.type("/");
  await expect(slash(page)).toBeVisible();
  expect(await onTop(slash(page).getByRole("option").first())).toBe(true);
});

test("K1461-UI-009 読む形には出さない：詳細の読む形（本文を直す前）とナレッジの読む形（kn-tree）で本文の字を選んでも浮く帯は出ず、本文は書けない（textbox「本文」が無い）", async ({
  page,
  browser,
}) => {
  await mockBodyEdit(page, bodyServer());
  await startEdit(page);
  await page.getByRole("button", { name: "やめる", exact: true }).click();
  await expect(frame(page)).toHaveCount(0);
  await readBody(page).locator("p").first().selectText();
  await expect(bubble(page)).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "本文", exact: true })).toHaveCount(0);

  const p2 = await (await browser.newContext()).newPage();
  await guard(p2);
  await openState(p2, "kn-tree", 1440);
  const body = p2.getByRole("region", { name: "本文" });
  await expect(body).toBeVisible();
  await body.locator("p").first().selectText();
  await expect(bubble(p2)).toHaveCount(0);
  await expect(p2.getByRole("textbox", { name: "本文", exact: true })).toHaveCount(0);
});
