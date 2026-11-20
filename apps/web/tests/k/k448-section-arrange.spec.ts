// K-448「画面：見出しを足す・並べ替える・消す」の画面の試験（実 Chrome・実装より先に積む）。
//   正のモック：/dev/mock/f4/f4-add-section・f4-add-section-name・f4-remove-section（本番と同じ部品 features/F4/sections/add-views.tsx・まとめ役の下絵の直しの後の形）。
//   詳細の画面と getTicket は前からの土台（approve-complete.harness.ts の mockApi）。区画を直す口 updateTicketSection は網の手前で差し替える
//   （口の葉 K-432 と同時に書いているため。答えの形は 11_tickets/K-432.md）。差し替えの道具は K-447 が持つ sections-mock.ts（この葉は K-447 に依存する）。
//   足す＝version なしの { text: "" }（自由欄は label つき）・並べ替え＝{ position } だけ（version を送らない）・消す＝{ version, remove: true }（消せるのは自由欄だけ・D-128.28）。
//   書き方は 11_tickets/K-448.md の「画面の形」「画面が送る値」。固定の待ちは使わない。getByLabel・getByRole・getByText の name は exact（頭が決まった名前は正規表現）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Locator, type Page } from "@playwright/test";
import type { FidelityPair } from "../../../../scripts/ci/fidelity_compare.mjs";
import { TICKET } from "../features/F5/approve-complete.harness";
import {
  CONFLICT_TEXT,
  DEFAULT_SECTIONS,
  KIND_MOCK5,
  WIDTHS,
  conflict,
  frameOf,
  mockSections,
  msg,
  openDetail,
  order,
  overflowX,
  readSection,
  sent,
  startBtn,
  type SecRow,
} from "./sections-mock";
import { MATCH_WIDTHS, matchMock } from "./stage2-match";

test.use({ timezoneId: "Asia/Tokyo" });

const FREE = "free_a1b2";
const withFree = (label = "調査メモ", text = "調べたこと"): SecRow[] => [
  ...DEFAULT_SECTIONS(),
  { key: FREE, label, text, version: 1, position: 60, free: true },
];
const trigger = (page: Page): Locator => page.getByRole("button", { name: /^＋ 見出しを足す/ });
const triggerName = (names: string[]): string => `＋ 見出しを足す（${names.join("・")} など）`;
const popup = (page: Page): Locator => page.getByRole("menu");
const item = (page: Page, label: string): Locator => popup(page).getByRole("menuitem", { name: new RegExp(`^${label}`) });
const grip = (page: Page, label: string): Locator =>
  readSection(page, label).getByRole("button", { name: `${label}を並べ替える`, exact: true });
const removeBtn = (page: Page, label: string): Locator =>
  readSection(page, label).getByRole("button", { name: `${label}を消す`, exact: true });
const dialog = (page: Page): Locator => page.getByRole("dialog");
/** 見出しの文字（つまみ・印・消すを除いた区画の名前）を並びの順に */
const names = (page: Page): Promise<string[]> =>
  page
    .locator(".k-detail-doc section.k-section")
    .evaluateAll((ss) => ss.map((s) => s.getAttribute("aria-label") ?? ""));
const alertWith = (page: Page, text: string): Locator => page.getByRole("alert").filter({ hasText: text });
const NAME_EMPTY = "区画の名前を書いてください";
const LIMIT_TEXT = "区画は 20 までです。足すには、使わない区画を消してください。";
const MEMBERS5 = ["前提と制約", "相手", "成果物", "決定ログ", "リスクと懸念", "自由欄"];

async function open(page: Page, o: Parameters<typeof mockSections>[1] = {}, width = 1440) {
  const m = await mockSections(page, o);
  await openDetail(page, width);
  return m;
}
/** 「自由欄」を選んで名前の小窓まで */
async function nameDialog(page: Page): Promise<Locator> {
  await trigger(page).click();
  await item(page, "自由欄").click();
  const d = dialog(page).filter({ hasText: "自由欄に名前を付ける" });
  await expect(d).toBeVisible();
  return d;
}

// ---------------------------------------------------------------- 見た目の突き合わせの組
const BOX = ["width", "height", "x", "y", "background-color", "border-top-color", "border-top-left-radius"];
const TXT = ["font-size", "font-weight", "color", "line-height", "x", "texts"];
const CTL = ["width", "height", "x", "font-size", "color", "background-color", "border-top-color", "opacity", "texts"];
const mk = (rows: readonly (readonly [string, string, readonly string[]])[]): FidelityPair[] =>
  rows.map(([role, sel, props]) => ({ name: role, role, canvas: sel, app: sel, props: [...props] }));
const DOC_PAIRS = mk([
  ["head", ".k-f4-add-head", ["x", "width", "font-size", "font-weight", "color", "line-height", "border-bottom-color"]],
  ["grip", ".k-f4-add-grip", ["x", "width", "height", "color", "opacity"]],
  ["required", ".k-f4-add-head .k-badge", ["x", "width", "height", "font-size", "color", "background-color", "texts"]],
  ["start", '.k-f4-add-head button[aria-label$="を書く"]', CTL],
  ["remove", '.k-f4-add-head button[aria-label$="を消す"]', CTL],
  ["trigger", ".k-f4-add-trigger", ["x", "width", "height", "font-size", "color", "border-top-color", "opacity", "texts"]],
  ["popup", ".k-f4-add-popup", BOX],
  ["caption", ".k-f4-add-caption", TXT],
  ["item", ".k-f4-add-item", ["x", "width", "height", "opacity", "texts"]],
]);
const DIALOG_PAIRS = mk([
  ["box", ".k-dialog", BOX],
  ["title", ".k-dialog-title", TXT],
  ["field", ".k-dialog .k-input", ["x", "width", "height", "font-size", "color", "border-top-color"]],
  ["acts", ".k-dialog-actions .k-btn", CTL],
  ["body", ".k-dialog-describe", TXT],
]);
/** 下絵（render-detail.tsx・detail-samples.tsx）の見本の区画（まとめ役の直しの後：3 つ目は自由欄「調査メモ」・本文は実施事項の見本の 3 行） */
const MOCK_GOAL = "山田様の問い合わせ（保守の範囲）に、今日中に一次返信する";
const MOCK_DONE = "山田様に一次返信のメールが届いている\n詳しい回答の期日を伝えている";
const MOCK_FREE = "☐ 山田様の問い合わせを読む\n☑ 保守の範囲を確かめる\n☐ 返信の文面を書く";
const mock3 = (): SecRow[] => [
  { key: "purpose", label: "目的", text: MOCK_GOAL, version: 1, position: 10 },
  { key: "done", label: "完了の条件", text: MOCK_DONE, version: 1, position: 20 },
  { key: FREE, label: "調査メモ", text: MOCK_FREE, version: 1, position: 30, free: true },
  { key: "decisions", label: "決定ログ", text: "11/20 高本：回答は今日中に一次返信する", version: 1, position: 40 },
];
async function driveMock(page: Page, width: number, step: "menu" | "name" | "remove"): Promise<void> {
  await mockSections(page, { sections: mock3(), kind: KIND_MOCK5 });
  await page.setViewportSize({ width, height: width === 375 ? 812 : 900 });
  expect((await page.goto(`/tickets/${TICKET}`))?.status()).toBe(200);
  await expect(readSection(page, "目的")).toBeVisible();
  if (step === "menu") {
    await trigger(page).click();
    await expect(popup(page)).toBeVisible();
  } else if (step === "name") {
    const d = await nameDialog(page);
    await d.getByRole("textbox", { name: "区画の名前", exact: true }).fill("お客様への説明");
  } else {
    await removeBtn(page, "調査メモ").click();
    await expect(dialog(page)).toBeVisible();
  }
}

// ---------------------------------------------------------------- 入口

test("K448-UI-001 入口：読む形の各区画の見出しに、左のつまみ・名前・（必須の区画だけ）「必須」の印・右に「消す」。必須の区画（目的・完了の条件・実施事項）と自由欄でない区画（前提と制約）の「消す」は押せない形（title は「必須の区画は消せません」「消せるのは自由欄だけです」）、自由欄の「消す」は押せる。「＋ 見出しを足す（…など）」が本文の下に在る。開いた時点の口は getTicket 1 回だけ（ticket_kinds も PATCH も 0 回）", async ({
  page,
}) => {
  const sections = [...withFree(), { key: "constraints", label: "前提と制約", text: "- 月末まで", version: 1, position: 30 }];
  const m = await open(page, { sections });
  for (const l of ["目的", "完了の条件", "実施事項"]) {
    await expect(readSection(page, l).locator("h2.k-f4-add-head .k-badge")).toHaveText("必須");
    await expect(removeBtn(page, l)).toHaveAttribute("aria-disabled", "true");
    await expect(removeBtn(page, l)).toHaveAttribute("title", "必須の区画は消せません");
    await expect(grip(page, l)).toBeVisible();
  }
  await expect(readSection(page, "前提と制約").locator(".k-badge")).toHaveCount(0);
  await expect(removeBtn(page, "前提と制約")).toHaveAttribute("aria-disabled", "true");
  await expect(removeBtn(page, "前提と制約")).toHaveAttribute("title", msg("E-SEC-008"));
  await expect(removeBtn(page, "調査メモ")).not.toHaveAttribute("aria-disabled", "true");
  await expect(readSection(page, "調査メモ").locator(".k-badge")).toHaveCount(0);
  await expect(trigger(page)).toBeVisible();
  expect(m.ticketReads).toBe(1);
  expect(m.kindReads).toBe(0);
  expect(m.patches).toHaveLength(0);
});

test("K448-UI-002 入口：「＋ 見出しを足す」を押すと「足す見出しを選ぶ」の一覧：必須でない種別の区画（前提と制約・相手・成果物・決定ログ・リスクと懸念）と最後に「自由欄」（名前を付けて、自由に書く）。もうある区画は「もうあります」で押せない。成果物・決定ログは押せない形（「ここでは足せません」・口が書けない区画）。テスト仕様と隠れた自由欄（free）は並べない。ボタンの字は並べた名前に「など」", async ({
  page,
}) => {
  const sections = [...DEFAULT_SECTIONS(), { key: "constraints", label: "前提と制約", text: "- 月末まで", version: 1, position: 30 }];
  const m = await open(page, { sections });
  await expect(trigger(page)).toHaveText(triggerName(MEMBERS5));
  await trigger(page).click();
  await expect(popup(page)).toContainText("足す見出しを選ぶ");
  await expect(popup(page).getByRole("menuitem")).toHaveCount(6);
  await expect(item(page, "前提と制約")).toContainText("もうあります");
  await expect(item(page, "前提と制約")).toHaveAttribute("data-disabled", "");
  await expect(item(page, "相手")).toContainText("宛先・CC・先方の担当");
  await expect(item(page, "成果物")).toContainText("作ったもの（請求書・見積・メール など）");
  await expect(item(page, "自由欄")).toContainText("名前を付けて、自由に書く");
  await expect(popup(page).getByRole("menuitem", { name: /^テスト仕様/ })).toHaveCount(0);
  for (const l of ["成果物", "決定ログ"]) {
    await expect(item(page, l)).toHaveAttribute("data-disabled", "");
    await expect(item(page, l).locator("[title]").first()).toHaveAttribute("title", "ここでは足せません");
    await item(page, l).click({ force: true });
  }
  expect(await names(page)).toEqual(["目的", "完了の条件", "実施事項", "前提と制約"]);
  expect(m.patches).toHaveLength(0);
});

// ---------------------------------------------------------------- 足す

test("K448-UI-003 入力：「相手」を選ぶ：口に 1 回（PATCH /sections/counterpart・体は { text: \"\" } だけ＝version も label も送らない）。getTicket を読み直し（別の GET）、「相手」が本文の最後に空の区画で出る。一覧は閉じ、一覧の「相手」は「もうあります」に替わる", async ({
  page,
}) => {
  const m = await open(page);
  await trigger(page).click();
  await item(page, "相手").click();
  await expect(readSection(page, "相手")).toBeVisible();
  expect(m.patches).toHaveLength(1);
  expect(m.patches[0]!.key).toBe("counterpart");
  expect(m.patches[0]!.body).toEqual({ text: "" });
  expect(m.ticketReads).toBe(2);
  expect(await names(page)).toEqual(["目的", "完了の条件", "実施事項", "相手"]);
  await expect(readSection(page, "相手").locator("p.k-pre")).toHaveText("");
  await expect(popup(page)).toHaveCount(0);
  await trigger(page).click();
  await expect(item(page, "相手")).toContainText("もうあります");
  expect(order(m)).toEqual(["purpose", "done", "todo", "counterpart"]);
});

test("K448-UI-004 入力：「自由欄」を選ぶ→「自由欄に名前を付ける」の小窓に名前「お客様への説明」を入れて「足す」：口に 1 回（鍵は free_ ＋英小文字と数字・体は { text: \"\", label: \"お客様への説明\" }）。小窓が閉じ、その名前の区画が最後に出て「消す」が押せる。同じ名前で続けて足してもよい（鍵は別）", async ({
  page,
}) => {
  const m = await open(page);
  const d = await nameDialog(page);
  await d.getByRole("textbox", { name: "区画の名前", exact: true }).fill("お客様への説明");
  await d.getByRole("button", { name: "足す", exact: true }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(readSection(page, "お客様への説明")).toBeVisible();
  expect(m.patches[0]!.key).toMatch(/^free_[a-z0-9]{1,16}$/);
  expect(m.patches[0]!.body).toEqual({ text: "", label: "お客様への説明" });
  expect(await names(page)).toEqual(["目的", "完了の条件", "実施事項", "お客様への説明"]);
  await expect(removeBtn(page, "お客様への説明")).not.toHaveAttribute("aria-disabled", "true");
  const d2 = await nameDialog(page);
  await d2.getByRole("textbox", { name: "区画の名前", exact: true }).fill("お客様への説明");
  await d2.getByRole("button", { name: "足す", exact: true }).click();
  await expect(dialog(page)).toHaveCount(0);
  expect(m.patches).toHaveLength(2);
  expect(m.patches[1]!.key).not.toBe(m.patches[0]!.key);
  await expect(page.locator('section.k-section[aria-label="お客様への説明"]')).toHaveCount(2);
});

test("K448-UI-005 入力：名前が空（空白だけ）で「足す」：口に 0 回・名前の欄の下に「区画の名前を書いてください」・欄は aria-invalid・小窓は開いたまま。名前を入れ直すと足せる", async ({
  page,
}) => {
  const m = await open(page);
  const d = await nameDialog(page);
  const box = d.getByRole("textbox", { name: "区画の名前", exact: true });
  await box.fill("   ");
  await d.getByRole("button", { name: "足す", exact: true }).click();
  await expect(d.locator(".k-err")).toHaveText(NAME_EMPTY);
  await expect(box).toHaveAttribute("aria-invalid", "true");
  await expect(d).toBeVisible();
  expect(m.patches).toHaveLength(0);
  await box.fill("調査メモ");
  await d.getByRole("button", { name: "足す", exact: true }).click();
  await expect(readSection(page, "調査メモ")).toBeVisible();
  expect(m.patches).toHaveLength(1);
});

test("K448-UI-006 操作の揺れ：名前の小窓を「やめる」・Esc で閉じる：口に 0 回・区画は増えない・次に開いた名前の欄は空", async ({ page }) => {
  const m = await open(page);
  const d = await nameDialog(page);
  await d.getByRole("textbox", { name: "区画の名前", exact: true }).fill("途中の名前");
  await d.getByRole("button", { name: "やめる", exact: true }).click();
  await expect(dialog(page)).toHaveCount(0);
  const d2 = await nameDialog(page);
  await expect(d2.getByRole("textbox", { name: "区画の名前", exact: true })).toHaveValue("");
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toHaveCount(0);
  expect(m.patches).toHaveLength(0);
  expect(await names(page)).toEqual(["目的", "完了の条件", "実施事項"]);
});

test("K448-UI-007 守り：区画が 20 になったら、「＋ 見出しを足す」は押せない形（aria-disabled）で、下に「区画は 20 までです。足すには、使わない区画を消してください。」。押しても一覧は開かず、口に 0 回。19 のときは押せる", async ({
  page,
}) => {
  const free = (n: number): SecRow => ({ key: `free_a${n}`, label: `メモ ${n}`, text: "", version: 1, position: 100 + n, free: true });
  const nineteen = [...DEFAULT_SECTIONS(), ...Array.from({ length: 16 }, (_, i) => free(i + 1))];
  const m = await open(page, { sections: nineteen });
  await expect(trigger(page)).not.toHaveAttribute("aria-disabled", "true");
  await expect(page.getByText(LIMIT_TEXT, { exact: true })).toHaveCount(0);
  m.sections.push(free(17));
  await page.reload();
  await expect(readSection(page, "目的")).toBeVisible();
  expect(m.sections).toHaveLength(20);
  await expect(trigger(page)).toHaveAttribute("aria-disabled", "true");
  await expect(page.getByText(LIMIT_TEXT, { exact: true })).toBeVisible();
  await trigger(page).click({ force: true });
  await expect(popup(page)).toHaveCount(0);
  expect(m.patches).toHaveLength(0);
});

test("K448-UI-008 手順 S1 の失敗：失敗：別のタブで先に 20 になっていて口が 409（E-SEC-006）：一覧を閉じ、「＋ 見出しを足す」の下の赤い箱（role=alert）に正本の文。区画は増えない。口は 1 回", async ({
  page,
}) => {
  const m = await open(page);
  m.next = [conflict("E-SEC-006")];
  await trigger(page).click();
  await item(page, "相手").click();
  await expect(alertWith(page, msg("E-SEC-006"))).toBeVisible();
  expect(await names(page)).toEqual(["目的", "完了の条件", "実施事項"]);
  expect(m.patches).toHaveLength(1);
});

// ---------------------------------------------------------------- 並べ替え

test("K448-UI-009 入力：目的のつまみで ↓ キー：口に 1 回（PATCH /sections/purpose・体は { position: 1 } だけ＝version を送らない）。getTicket を読み直し、並びが 完了の条件・目的・実施事項。もう一度 ↑ で元に戻る", async ({
  page,
}) => {
  const m = await open(page);
  await grip(page, "目的").focus();
  await page.keyboard.press("ArrowDown");
  await expect.poll(() => names(page)).toEqual(["完了の条件", "目的", "実施事項"]);
  expect(m.patches).toHaveLength(1);
  expect(m.patches[0]!.key).toBe("purpose");
  expect(m.patches[0]!.body).toEqual({ position: 1 });
  expect(m.ticketReads).toBe(2);
  expect(order(m)).toEqual(["done", "purpose", "todo"]);
  await grip(page, "目的").focus();
  await page.keyboard.press("ArrowUp");
  await expect.poll(() => names(page)).toEqual(["目的", "完了の条件", "実施事項"]);
  expect(m.patches[1]!.body).toEqual({ position: 0 });
});

test("K448-UI-010 入力：いちばん上の区画の ↑ といちばん下の区画の ↓ は何もしない（口に 0 回）。押した Enter・Space でも何も起きない", async ({
  page,
}) => {
  const m = await open(page);
  await grip(page, "目的").focus();
  await page.keyboard.press("ArrowUp");
  await grip(page, "実施事項").focus();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Space");
  expect(m.patches).toHaveLength(0);
  expect(await names(page)).toEqual(["目的", "完了の条件", "実施事項"]);
});

test("K448-UI-011 入力：つまみをマウスでつかんで下へ動かす（実ポインタ）：目的のつまみを実施事項の下まで動かして放すと、口に 1 回（体は { position: 2 }）。並びが 完了の条件・実施事項・目的。実施事項の途中で放しても、上の区画の上で放しても、位置はその場所で決まる", async ({
  page,
}) => {
  const m = await open(page);
  const g = (await grip(page, "目的").boundingBox())!;
  const t = (await readSection(page, "実施事項").boundingBox())!;
  await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2);
  await page.mouse.down();
  await page.mouse.move(g.x + g.width / 2, t.y + t.height - 4, { steps: 12 });
  await page.mouse.up();
  await expect.poll(() => names(page)).toEqual(["完了の条件", "実施事項", "目的"]);
  expect(m.patches).toHaveLength(1);
  expect(m.patches[0]!.body).toEqual({ position: 2 });
  expect(order(m)).toEqual(["done", "todo", "purpose"]);
});

test("K448-UI-012 手順 S1 の失敗：失敗：並べ替えの口が 503（E-PAGE-003）：「＋ 見出しを足す」の下の赤い箱に正本の文。並びは元のまま（見出しの順が変わらない）。もう一度 ↓ を押すと送れて並びが変わる", async ({
  page,
}) => {
  const m = await open(page);
  m.next = [{ status: 503, body: { error: "unavailable", code: "E-PAGE-003", message: msg("E-PAGE-003") } }];
  await grip(page, "目的").focus();
  await page.keyboard.press("ArrowDown");
  await expect(alertWith(page, msg("E-PAGE-003"))).toBeVisible();
  expect(await names(page)).toEqual(["目的", "完了の条件", "実施事項"]);
  await grip(page, "目的").focus();
  await page.keyboard.press("ArrowDown");
  await expect.poll(() => names(page)).toEqual(["完了の条件", "目的", "実施事項"]);
  expect(m.patches).toHaveLength(2);
});

// ---------------------------------------------------------------- 消す

test("K448-UI-013 入口：自由欄の「消す」を押すと確かめ「「調査メモ」を消しますか」・説明「この区画の中身も一緒に消えます。中身は版に残るので、版と差分から戻せます。」・足に「やめる」「消す」。確かめを開いただけでは口に 0 回", async ({
  page,
}) => {
  const m = await open(page, { sections: withFree() });
  await removeBtn(page, "調査メモ").click();
  const d = dialog(page);
  await expect(d.getByRole("heading", { name: "「調査メモ」を消しますか", exact: true })).toBeVisible();
  await expect(d).toContainText("この区画の中身も一緒に消えます。中身は版に残るので、版と差分から戻せます。");
  await expect(d.getByRole("button", { name: "やめる", exact: true })).toBeVisible();
  await expect(d.getByRole("button", { name: "消す", exact: true })).toBeVisible();
  expect(m.patches).toHaveLength(0);
});

test("K448-UI-014 操作の揺れ：確かめを「やめる」・Esc：口に 0 回・区画は残る・焦点は押した「消す」に戻る", async ({ page }) => {
  const m = await open(page, { sections: withFree() });
  await removeBtn(page, "調査メモ").click();
  await dialog(page).getByRole("button", { name: "やめる", exact: true }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(removeBtn(page, "調査メモ")).toBeFocused();
  await removeBtn(page, "調査メモ").click();
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toHaveCount(0);
  expect(m.patches).toHaveLength(0);
  expect(await names(page)).toContain("調査メモ");
});

test("K448-UI-015 入力：確かめで「消す」：口に 1 回（PATCH /sections/free_a1b2・体は { version: 1, remove: true }）。確かめが閉じ、getTicket を読み直して（別の GET）区画が本文から消える。ほかの区画は変わらない。開き直しても出ない", async ({
  page,
}) => {
  const m = await open(page, { sections: withFree() });
  await removeBtn(page, "調査メモ").click();
  await dialog(page).getByRole("button", { name: "消す", exact: true }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect.poll(() => names(page)).toEqual(["目的", "完了の条件", "実施事項"]);
  expect(m.patches).toHaveLength(1);
  expect(m.patches[0]!.key).toBe(FREE);
  expect(m.patches[0]!.body).toEqual({ version: 1, remove: true });
  expect(m.ticketReads).toBe(2);
  await page.reload();
  await expect(readSection(page, "目的")).toBeVisible();
  expect(await names(page)).toEqual(["目的", "完了の条件", "実施事項"]);
});

test("K448-UI-016 守り：必須の区画と自由欄でない区画の「消す」は押せない形：押しても確かめは開かず、口に 0 回。title は必須が「必須の区画は消せません」・必須でない種別の区画が「消せるのは自由欄だけです」", async ({
  page,
}) => {
  const sections = [...DEFAULT_SECTIONS(), { key: "constraints", label: "前提と制約", text: "- 月末まで", version: 1, position: 30 }];
  const m = await open(page, { sections });
  for (const [l, title] of [
    ["目的", "必須の区画は消せません"],
    ["実施事項", "必須の区画は消せません"],
    ["前提と制約", msg("E-SEC-008")],
  ] as const) {
    await expect(removeBtn(page, l)).toHaveAttribute("title", title);
    await removeBtn(page, l).click({ force: true });
    await removeBtn(page, l).focus();
    await page.keyboard.press("Enter");
    await expect(dialog(page)).toHaveCount(0);
  }
  expect(m.patches).toHaveLength(0);
});

test("K448-UI-017 手順 S2 の失敗：失敗：消す前に別の人が区画を直していて口が 409（E-SEC-004）：確かめは開いたまま、中に赤い箱で口の文（先に直した人の名前入り）。区画は残り、getTicket を読み直す（版が新しくなる）。もう一度「消す」を押すと新しい版（2）で送れて消える", async ({
  page,
}) => {
  const m = await open(page, { sections: withFree() });
  m.before = (n, _key, mm) => {
    const s = mm.sections.find((x) => x.key === FREE);
    if (n === 1 && s) {
      s.version = 2;
      s.text = "別の人が書いた";
    }
  };
  m.next = [conflict("E-SEC-004", CONFLICT_TEXT)];
  await removeBtn(page, "調査メモ").click();
  await dialog(page).getByRole("button", { name: "消す", exact: true }).click();
  await expect(dialog(page)).toContainText(CONFLICT_TEXT);
  await expect(readSection(page, "調査メモ")).toBeVisible();
  await expect.poll(() => m.ticketReads).toBe(2);
  await dialog(page).getByRole("button", { name: "消す", exact: true }).click();
  await expect(dialog(page)).toHaveCount(0);
  expect(sent(m).map((p) => p.version)).toEqual([1, 2]);
  await expect.poll(() => names(page)).toEqual(["目的", "完了の条件", "実施事項"]);
});

test("K448-UI-018 手順 S2 の失敗：失敗：消す口が 503（E-PAGE-003）：確かめの中の赤い箱に正本の文・区画は残る・確かめは開いたまま。もう一度押すと同じ体で送れて消える", async ({
  page,
}) => {
  const m = await open(page, { sections: withFree() });
  m.next = [{ status: 503, body: { error: "unavailable", code: "E-PAGE-003", message: msg("E-PAGE-003") } }];
  await removeBtn(page, "調査メモ").click();
  await dialog(page).getByRole("button", { name: "消す", exact: true }).click();
  await expect(dialog(page)).toContainText(msg("E-PAGE-003"));
  await expect(readSection(page, "調査メモ")).toBeVisible();
  await dialog(page).getByRole("button", { name: "消す", exact: true }).click();
  await expect(dialog(page)).toHaveCount(0);
  expect(m.patches.map((p) => p.body)).toEqual([
    { version: 1, remove: true },
    { version: 1, remove: true },
  ]);
});

test("K448-UI-019 操作の揺れ：二度押し：答えを止めた間に確かめの「消す」を押し、口に 1 回届いたのを待ってから、確かめのボタンが押せない（busy）のを見てもう 1 回押す。口は 1 回だけ。答えを返すと確かめが閉じて区画が消える", async ({
  page,
}) => {
  const m = await open(page, { sections: withFree() });
  const release = m.hold();
  await removeBtn(page, "調査メモ").click();
  const ok = dialog(page).getByRole("button", { name: "消す", exact: true });
  await ok.click();
  await expect.poll(() => m.patches.length).toBe(1);
  await expect(ok).toBeDisabled();
  await ok.click({ force: true });
  expect(m.patches).toHaveLength(1);
  release();
  await expect(dialog(page)).toHaveCount(0);
  await expect.poll(() => names(page)).toEqual(["目的", "完了の条件", "実施事項"]);
  expect(m.patches).toHaveLength(1);
});

// ---------------------------------------------------------------- そのほかの守り

test("K448-UI-020 守り：どれかの区画を書いている間（K-447）は、見出しのつまみと「消す」と「＋ 見出しを足す」が押せない形（title「書き終えてから」）：押しても一覧・確かめは開かず、口に 0 回。書いている区画の頭は書く形の頭に替わる。書き終える・やめるで元に戻り、押せる", async ({
  page,
}) => {
  const m = await open(page, { sections: withFree() });
  await startBtn(page, "目的").click();
  await expect(frameOf(page, "目的")).toBeVisible();
  await expect(trigger(page)).toHaveAttribute("aria-disabled", "true");
  await expect(trigger(page)).toHaveAttribute("title", "書き終えてから足します");
  await trigger(page).click({ force: true });
  await expect(popup(page)).toHaveCount(0);
  await expect(grip(page, "完了の条件")).toHaveAttribute("aria-disabled", "true");
  await expect(removeBtn(page, "調査メモ")).toHaveAttribute("aria-disabled", "true");
  await removeBtn(page, "調査メモ").click({ force: true });
  await expect(dialog(page)).toHaveCount(0);
  await grip(page, "完了の条件").focus();
  await page.keyboard.press("ArrowDown");
  expect(m.patches).toHaveLength(0);
  await frameOf(page, "目的").getByRole("button", { name: "やめる", exact: true }).click();
  await expect(trigger(page)).not.toHaveAttribute("aria-disabled", "true");
  await expect(removeBtn(page, "調査メモ")).not.toHaveAttribute("aria-disabled", "true");
  await trigger(page).click();
  await expect(popup(page)).toBeVisible();
});

test("K448-UI-021 入口：キーボードだけで足す：「＋ 見出しを足す」に焦点 → Enter で一覧 → ↓ で先頭の「前提と制約」→ Enter で足せる。一覧は Esc で閉じて焦点が「＋ 見出しを足す」に戻り、口に 0 回", async ({
  page,
}) => {
  const m = await open(page);
  await trigger(page).focus();
  await page.keyboard.press("Enter");
  await expect(popup(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(popup(page)).toHaveCount(0);
  await expect(trigger(page)).toBeFocused();
  expect(m.patches).toHaveLength(0);
  await page.keyboard.press("Enter");
  await expect(popup(page)).toBeVisible();
  await page.keyboard.press("ArrowDown");
  await expect(popup(page).getByRole("menuitem").first()).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(readSection(page, "前提と制約")).toBeVisible();
  expect(m.patches).toHaveLength(1);
  expect(m.patches[0]!.key).toBe("constraints");
  await startBtn(page, "目的").focus();
  await page.keyboard.press("Shift+Tab");
  await expect(grip(page, "目的")).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect.poll(() => m.patches.length).toBe(2);
  expect(m.patches[1]!.body).toEqual({ position: 1 });
});

test("K448-UI-022 失敗：getTicket の答えに種別の区画（kind.sections）が無い（前の口）：必須の印は出さず、「消す」は鍵で決める（自由欄だけ押せる）。「＋ 見出しを足す」は「自由欄」だけで、ボタンの字は「（自由欄 など）」。足す・消す・並べ替えは動く", async ({
  page,
}) => {
  const m = await open(page, { sections: withFree(), withKindSections: false });
  await expect(page.locator(".k-detail-doc .k-badge")).toHaveCount(0);
  await expect(removeBtn(page, "目的")).toHaveAttribute("aria-disabled", "true");
  await expect(removeBtn(page, "調査メモ")).not.toHaveAttribute("aria-disabled", "true");
  await expect(trigger(page)).toHaveText(triggerName(["自由欄"]));
  await trigger(page).click();
  await expect(popup(page).getByRole("menuitem")).toHaveCount(1);
  await item(page, "自由欄").click();
  await expect(dialog(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await grip(page, "目的").focus();
  await page.keyboard.press("ArrowDown");
  await expect.poll(() => m.patches.length).toBe(1);
  expect(m.kindReads).toBe(0);
});

test("K448-UI-023 入力：幅 375・768・1440：読む形（長い名前の自由欄を含む）・一覧・名前の小窓・消す確かめを開いても横溢れ 0。小窓は画面の中（左が 0 以上・右が幅以下・足のボタンが見える）。つまみと「消す」は押せる大きさ（24px 以上）。幅 3 つを 1 本で流すので 180 秒", async ({
  page,
}) => {
  test.setTimeout(180_000);
  const long = "とても長い名前の自由欄でも折り返して画面の中に収まる確かめ".repeat(2);
  await mockSections(page, { sections: withFree(long) });
  for (const w of WIDTHS) {
    await openDetail(page, w);
    expect(await overflowX(page), `読む形 幅 ${w}`).toBe(0);
    for (const b of [grip(page, "目的"), removeBtn(page, long)]) {
      const r = (await b.boundingBox())!;
      expect(r.width, `幅 ${w} の押せる大きさ（幅）`).toBeGreaterThanOrEqual(24);
      expect(r.height, `幅 ${w} の押せる大きさ（高さ）`).toBeGreaterThanOrEqual(24);
    }
    await trigger(page).click();
    await expect(popup(page)).toBeVisible();
    const p = (await popup(page).boundingBox())!;
    expect(p.x, `幅 ${w} の一覧の左`).toBeGreaterThanOrEqual(0);
    expect(p.x + p.width, `幅 ${w} の一覧の右`).toBeLessThanOrEqual(w);
    await item(page, "自由欄").click();
    const d = dialog(page);
    await expect(d).toBeVisible();
    const r = (await d.boundingBox())!;
    expect(r.x).toBeGreaterThanOrEqual(0);
    expect(r.x + r.width).toBeLessThanOrEqual(w);
    expect(await overflowX(page), `名前の小窓 幅 ${w}`).toBe(0);
    await d.getByRole("button", { name: "やめる", exact: true }).click();
    await removeBtn(page, long).click();
    await expect(dialog(page)).toBeVisible();
    const c = (await dialog(page).getByRole("button", { name: "消す", exact: true }).boundingBox())!;
    expect(c.x + c.width, `幅 ${w} の確かめの足の右`).toBeLessThanOrEqual(w);
    expect(await overflowX(page), `消す確かめ 幅 ${w}`).toBe(0);
    await dialog(page).getByRole("button", { name: "やめる", exact: true }).click();
  }
});

test("K448-UI-027 守り：口が書けない区画（成果物・決定ログ。K-432 は 404）は読むだけ：見出しにつまみ・「書く」・「消す」・必須の印が出ず、本文は読める。足す一覧の「成果物」「決定ログ」は押せない形（title「ここでは足せません」）で、押しても口 0 回。足せる区画の数には数える（口が数える消していない区画の全部）", async ({
  page,
}) => {
  const sections: SecRow[] = [
    ...DEFAULT_SECTIONS(),
    { key: "artifacts", label: "成果物", text: "11 月分の請求書（PDF）", version: 1, position: 60 },
    { key: "decisions", label: "決定ログ", text: "- 回答は今日中に一次返信する", version: 1, position: 70 },
  ];
  const m = await open(page, { sections });
  for (const l of ["成果物", "決定ログ"]) {
    await expect(readSection(page, l).locator("p.k-pre")).not.toHaveText("");
    await expect(readSection(page, l).getByRole("button")).toHaveCount(0);
    await expect(readSection(page, l).locator(".k-badge")).toHaveCount(0);
  }
  await grip(page, "目的").focus();
  await page.keyboard.press("ArrowDown");
  await expect.poll(() => m.patches.length).toBe(1);
  expect(m.patches[0]!.body).toEqual({ position: 1 });
  await trigger(page).click();
  for (const l of ["成果物", "決定ログ"]) {
    await expect(item(page, l)).toHaveAttribute("data-disabled", "");
    await item(page, l).click({ force: true });
  }
  expect(m.patches).toHaveLength(1);
});

// ---------------------------------------------------------------- 見た目（モックとの突き合わせ）

for (const [rowId, id, step, pairs] of [
  ["K448-UI-024", "f4-add-section", "menu", DOC_PAIRS],
  ["K448-UI-025", "f4-add-section-name", "name", [...DOC_PAIRS.slice(0, 5), ...DIALOG_PAIRS]],
  ["K448-UI-026", "f4-remove-section", "remove", [...DOC_PAIRS.slice(0, 5), ...DIALOG_PAIRS]],
] as const) {
  test(`${rowId} 見た目：モック ${id} と本番の同じ状態を幅 375・768・1440 で比べる：見出しの行（つまみ・名前・必須の印・消す）・「＋ 見出しを足す」・${step === "menu" ? "一覧の箱・見出し・項目" : "小窓の箱・題・欄・足のボタン"}の値が同じ（px は ±2）`, async ({
    browser,
  }) => {
    test.setTimeout(180_000);
    for (const w of MATCH_WIDTHS) {
      const { bad } = await matchMock(browser, id, w, (app) => driveMock(app, w, step), {
        pairs: [...pairs],
        base: "/dev/mock/f4",
      });
      expect(bad, bad.join("\n")).toEqual([]);
    }
  });
}
