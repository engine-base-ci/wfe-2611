// v1.0.4 K-1436（R4）「日付の欄 DateField の部品」の試験（実 Chrome・実装より先に積む）。決め D-128.192。
//   的は開発用の見本の頁 /dev/k/date-field（今日は 2026-12-02（水）で止めてある・開始日 12/03・期限 12/08・支払期日は空で誤りつき）。
//   正の絵は下絵 /dev/mock/v104-controls/create-start-open・create-due-open・create-due-range-open（写し .ticket-flow/out/v1.0.4/controls/shots/create-*-open*）。
//   口は呼ばない部品なので網の差し替えは無い。固定の待ちは使わない（小窓が見える・消える、出力の字が替わるを待つ）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Locator, type Page } from "@playwright/test";

const HERE = dirname(fileURLToPath(import.meta.url));
const K = join(HERE, "../../components/k");
const PATH = "/dev/k/date-field";
const EDGE_LG = 24; // 正本 spacing lg（狭い幅の小窓の両側の空き・popup-layer の maxWidth）

const field = (page: Page, name: string): Locator =>
  page.locator(".k-datefield").filter({ has: page.locator(`#${name}-label`) });
const trigger = (page: Page, name: string): Locator => field(page, name).locator(".k-datefield-trigger");
const pop = (page: Page): Locator => page.locator(".k-datefield-pop");
const day = (page: Page, label: string): Locator => pop(page).getByRole("button", { name: label, exact: true });
const out = (page: Page, name: string): Locator => page.locator(`output[data-value="${name}"]`);
const quick = (page: Page, label: string): Locator =>
  pop(page)
    .getByRole("group", { name: "すぐ決める" })
    .getByRole("button", { name: new RegExp(`^${label} `) });

async function openAt(page: Page, width = 1440): Promise<void> {
  await page.setViewportSize({ width, height: width === 375 ? 812 : 900 });
  const res = await page.goto(PATH);
  expect(res?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1, name: "日付の欄（K-1436）" })).toBeVisible();
}
async function openField(page: Page, name: string): Promise<void> {
  await trigger(page, name).click();
  await expect(pop(page)).toBeVisible();
}
const rect = (l: Locator) => l.evaluate((el) => el.getBoundingClientRect().toJSON() as DOMRect);
/** 正本のトークンの色を、計算した rgb の字にして返す（同じ頁で読む） */
const tokenRgb = (page: Page, name: string) =>
  page.evaluate((n) => {
    const probe = document.createElement("span");
    probe.style.backgroundColor = `var(${n})`;
    document.body.append(probe);
    const v = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return v;
  }, name);
const pseudo = (l: Locator, which: "::before" | "::after", props: string[]) =>
  l.evaluate(
    (el, a) => Object.fromEntries(a.props.map((p) => [p, getComputedStyle(el, a.which).getPropertyValue(p)])),
    { which, props },
  );

test("K1436-MK-001 部品のファイル：date-field.tsx は口を呼ばず（fetch(・call(・useQuery( が無い）日付の計算を features/F4/due/dates から読む。date-field.css に生の色（#・rgb(・color-mix(）が無く、正本の datefield-* の名前（升・丸・早見の列・月の送り・縁・区切り・開始日の輪・今日の点・焦点）を使う", async () => {
  const tsx = readFileSync(join(K, "date-field.tsx"), "utf8");
  const css = readFileSync(join(K, "date-field.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  for (const bad of ["fetch(", "call(", "useQuery("]) expect(tsx, bad).not.toContain(bad);
  expect(tsx).toContain('from "@/features/F4/due/dates"');
  for (const bad of [/#[0-9a-f]{3,8}\b/i, /rgba?\(/i, /color-mix\(/i]) expect(css, String(bad)).not.toMatch(bad);
  for (const name of [
    "--k-c-datefield-day-width",
    "--k-c-datefield-day-height",
    "--k-c-datefield-dot-width",
    "--k-c-datefield-dot-height",
    "--k-c-datefield-quick-width",
    "--k-c-datefield-q-width",
    "--k-c-datefield-nav-width",
    "--k-c-datefield-nav-height",
    "--k-c-datefield-pop-border",
    "--k-c-datefield-rule-border",
    "--k-c-datefield-other-shadow",
    "--k-c-datefield-today-top",
    "--k-c-datefield-focus-shadow",
    "--k-c-datefield-ring-border",
    "--k-c-datefield-ring-margin",
  ])
    expect(css, name).toContain(`var(${name})`);
});

test("K1436-UI-001 期限を開くと左に早見が 6 つ（今日・明日・今週の金曜・来週の月曜・1 週間後・月末）、それぞれ日付つき。頭は「期限」と選んだ日の大きな字「12月8日（火）」", async ({
  page,
}) => {
  await openAt(page);
  await openField(page, "due_on");
  const names = await pop(page).getByRole("group", { name: "すぐ決める" }).getByRole("button").allInnerTexts();
  expect(names.map((s) => s.replace(/\s+/g, " ").trim())).toEqual([
    "今日 12/02（水）",
    "明日 12/03（木）",
    "今週の金曜 12/04（金）",
    "来週の月曜 12/07（月）",
    "1 週間後 12/09（水）",
    "月末 12/31（木）",
  ]);
  await expect(pop(page).locator(".k-datefield-title")).toHaveText("期限");
  await expect(pop(page).locator(".k-datefield-big")).toHaveText("12月8日（火）");
});

test("K1436-UI-002 期限は今日より前を選べない：12/01 は aria-disabled・title「今日より前の日は選べません」で、押しても値は 12/08 のまま・小窓は開いたまま。開始日の欄では 12/01 を選べる", async ({
  page,
}) => {
  await openAt(page);
  await openField(page, "due_on");
  const past = day(page, "12月1日（火）");
  await expect(past).toHaveAttribute("aria-disabled", "true");
  await expect(past).toHaveAttribute("title", "今日より前の日は選べません");
  await past.click({ force: true });
  await expect(pop(page)).toBeVisible();
  await expect(out(page, "due_on")).toHaveText("2026-12-08");
  await page.keyboard.press("Escape");
  await expect(pop(page)).toBeHidden();
  await openField(page, "start_on");
  await expect(day(page, "12月1日（火）")).not.toHaveAttribute("aria-disabled", "true");
  await day(page, "12月1日（火）").click();
  await expect(pop(page)).toBeHidden();
  await expect(out(page, "start_on")).toHaveText("2026-12-01");
});

test("K1436-UI-003 早見を 1 回押すと決まって閉じる：期限で「来週の月曜」→ 小窓が消え、値 2026-12-07・欄の字「12/07（月）」・焦点は欄の引き金に戻る", async ({
  page,
}) => {
  await openAt(page);
  await openField(page, "due_on");
  await quick(page, "来週の月曜").click();
  await expect(pop(page)).toBeHidden();
  await expect(out(page, "due_on")).toHaveText("2026-12-07");
  await expect(trigger(page, "due_on")).toContainText("12/07（月）");
  await expect(trigger(page, "due_on")).toBeFocused();
});

test("K1436-UI-004 格子の日を 1 回押すと決まって閉じる：期限で 12月10日（木）→ 小窓が消え、値 2026-12-10・欄の字「12/10（木）」", async ({
  page,
}) => {
  await openAt(page);
  await openField(page, "due_on");
  await day(page, "12月10日（木）").click();
  await expect(pop(page)).toBeHidden();
  await expect(out(page, "due_on")).toHaveText("2026-12-10");
  await expect(trigger(page, "due_on")).toContainText("12/10（木）");
});

test("K1436-UI-005 開始日だけ「日付をなくす」がある：押すと小窓が消え、値は無し・欄の字「日付を選ぶ」。期限の小窓には「日付をなくす」が無く、開始日が無いので間の帯も開始日の輪も無い", async ({
  page,
}) => {
  await openAt(page);
  await openField(page, "start_on");
  await pop(page).getByRole("button", { name: "日付をなくす", exact: true }).click();
  await expect(pop(page)).toBeHidden();
  await expect(out(page, "start_on")).toHaveText("（なし）");
  await expect(trigger(page, "start_on")).toContainText("日付を選ぶ");
  await openField(page, "due_on");
  await expect(pop(page).getByRole("button", { name: "日付をなくす", exact: true })).toHaveCount(0);
  await expect(pop(page).locator(".k-datefield-day[data-range]")).toHaveCount(0);
  await expect(pop(page).locator(".k-datefield-day[data-other]")).toHaveCount(0);
});

test("K1436-UI-006 開始日 12/03〜期限 12/08 の間の帯（下絵 create-due-range-open）：間の 4 日（12/04〜12/07）だけ data-range・帯は升の幅いっぱい、開始日は升の右半分・期限は左半分。帯の色は正本 primary-soft で、同じ週の隣どうしの升に隙間が無い", async ({
  page,
}) => {
  await openAt(page);
  await openField(page, "due_on");
  const inRange = await pop(page)
    .locator(".k-datefield-day[data-range]")
    .evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
  expect(inRange).toEqual(["12月4日（金）", "12月5日（土）", "12月6日（日）", "12月7日（月）"]);
  const soft = await tokenRgb(page, "--k-primary-soft");
  const start = day(page, "12月3日（木）");
  const end = day(page, "12月8日（火）");
  await expect(start).toHaveAttribute("data-edge", "start");
  await expect(end).toHaveAttribute("data-edge", "end");
  const w = (await rect(start)).width;
  const sb = await pseudo(start, "::before", ["left", "right", "background-color"]);
  expect(Math.abs(parseFloat(sb.left ?? "") - w / 2)).toBeLessThanOrEqual(1);
  expect(sb["background-color"]).toBe(soft);
  const eb = await pseudo(end, "::before", ["left", "right", "background-color"]);
  expect(Math.abs(parseFloat(eb.right ?? "") - w / 2)).toBeLessThanOrEqual(1);
  expect(eb["background-color"]).toBe(soft);
  for (const label of ["12月4日（金）", "12月7日（月）"]) {
    const b = await pseudo(day(page, label), "::before", ["left", "right", "background-color"]);
    expect([b.left, b.right, b["background-color"]], label).toEqual(["0px", "0px", soft]);
  }
  // 同じ週（木 12/03・金 12/04・土 12/05）の升は隙間なく並ぶ（帯が切れない）
  const [a, b, c] = await Promise.all([
    rect(start),
    rect(day(page, "12月4日（金）")),
    rect(day(page, "12月5日（土）")),
  ]);
  expect(Math.abs(b.left - a.right)).toBeLessThanOrEqual(0.5);
  expect(Math.abs(c.left - b.right)).toBeLessThanOrEqual(0.5);
});

test("K1436-UI-007 升の中の丸：升は 44×44・丸は 36×36 で升の真ん中。開始日 12/03 は輪（地は card・内側の影に primary）・期限 12/08 は塗った丸（地 primary・字 on-primary）・今日 12/02 は点（aria-current=date・::after が 4×4）が同時に出る", async ({
  page,
}) => {
  await openAt(page);
  await openField(page, "due_on");
  const primary = await tokenRgb(page, "--k-primary");
  const card = await tokenRgb(page, "--k-card");
  const cell = day(page, "12月3日（木）");
  const dot = cell.locator(".k-datefield-dot");
  const [c, d] = await Promise.all([rect(cell), rect(dot)]);
  expect([Math.round(c.width), Math.round(c.height)]).toEqual([44, 44]);
  expect([Math.round(d.width), Math.round(d.height)]).toEqual([36, 36]);
  expect(Math.abs(c.left + c.width / 2 - (d.left + d.width / 2))).toBeLessThanOrEqual(1);
  expect(Math.abs(c.top + c.height / 2 - (d.top + d.height / 2))).toBeLessThanOrEqual(1);
  const ring = await dot.evaluate((el) => getComputedStyle(el).boxShadow);
  expect(ring).toContain("inset");
  expect(ring).toContain(primary);
  expect(await dot.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(card);
  const due = day(page, "12月8日（火）");
  await expect(due).toHaveAttribute("aria-pressed", "true");
  expect(await due.locator(".k-datefield-dot").evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(primary);
  const today = day(page, "12月2日（水）");
  await expect(today).toHaveAttribute("aria-current", "date");
  const after = await pseudo(today.locator(".k-datefield-dot"), "::after", ["width", "height", "content"]);
  expect([after.width, after.height]).toEqual(["4px", "4px"]);
  expect(after.content).not.toBe("none");
});

test("K1436-UI-008 開いたときの焦点は選んだ日（期限は 12月8日（火））。値の無い欄は今日（12月2日（水））", async ({
  page,
}) => {
  await openAt(page);
  await openField(page, "due_on");
  await expect(day(page, "12月8日（火）")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(pop(page)).toBeHidden();
  await openField(page, "pay_on");
  await expect(day(page, "12月2日（水）")).toBeFocused();
});

test("K1436-UI-009 キーボードの焦点の輪：キーボードで開いた期限の小窓で、焦点の日の升（button）は輪を出さず、中の丸の外に正本の輪（2px solid primary・外へ 1px）が出る", async ({
  page,
}) => {
  await openAt(page);
  await trigger(page, "due_on").focus();
  await page.keyboard.press("Enter");
  await expect(pop(page)).toBeVisible();
  const focused = day(page, "12月8日（火）");
  await expect(focused).toBeFocused();
  const primary = await tokenRgb(page, "--k-primary");
  expect(await focused.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe("none");
  const o = await focused.locator(".k-datefield-dot").evaluate((el) => {
    const s = getComputedStyle(el);
    return [s.outlineWidth, s.outlineStyle, s.outlineColor, s.outlineOffset];
  });
  expect(o).toEqual(["2px", "solid", primary, "1px"]);
});

test("K1436-UI-010 Esc で閉じる：期限の小窓で Esc → 小窓が消え、値は 2026-12-08 のまま・焦点は欄の引き金", async ({
  page,
}) => {
  await openAt(page);
  await openField(page, "due_on");
  await page.keyboard.press("Escape");
  await expect(pop(page)).toBeHidden();
  await expect(out(page, "due_on")).toHaveText("2026-12-08");
  await expect(trigger(page, "due_on")).toBeFocused();
});

test("K1436-UI-011 幅 1440：小窓は欄の下に重なり（上端は引き金の下端より下・左端は引き金の左端）、早見の列は格子の左で幅 136、月の送りは 32×32", async ({
  page,
}) => {
  await openAt(page, 1440);
  await openField(page, "due_on");
  const [t, p, q, cal] = await Promise.all([
    rect(trigger(page, "due_on")),
    rect(pop(page)),
    rect(pop(page).locator(".k-datefield-quick")),
    rect(pop(page).locator(".k-datefield-cal")),
  ]);
  expect(p.top).toBeGreaterThanOrEqual(t.bottom);
  expect(Math.abs(p.left - t.left)).toBeLessThanOrEqual(1);
  expect(q.right).toBeLessThanOrEqual(cal.left);
  expect(Math.round(q.width)).toBe(136);
  const nav = await rect(pop(page).getByRole("button", { name: "次の月", exact: true }));
  expect([Math.round(nav.width), Math.round(nav.height)]).toEqual([32, 32]);
});

test("K1436-UI-012 幅 375（767 以下）：小窓は画面の幅いっぱい（両側 24 空け・幅 327）、早見は格子の上に横並び、格子の 7 列で格子の幅を埋める", async ({
  page,
}) => {
  await openAt(page, 375);
  await openField(page, "due_on");
  const p = await rect(pop(page));
  expect(Math.abs(p.width - (375 - EDGE_LG * 2))).toBeLessThanOrEqual(1);
  expect(Math.abs(p.left - EDGE_LG)).toBeLessThanOrEqual(1);
  const [q, g] = await Promise.all([
    rect(pop(page).locator(".k-datefield-quick")),
    rect(pop(page).locator(".k-datefield-grid")),
  ]);
  expect(q.bottom).toBeLessThanOrEqual(g.top);
  const cols = await pop(page)
    .locator(".k-datefield-grid")
    .evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(" ").length);
  expect(cols).toBe(7);
  const first = await rect(day(page, "12月6日（日）"));
  const last = await rect(day(page, "12月12日（土）"));
  expect(Math.abs(first.left - g.left)).toBeLessThanOrEqual(1);
  expect(Math.abs(last.right - g.right)).toBeLessThanOrEqual(1);
});

test("K1436-UI-013 月の送り：「次の月」で「2027年 1月」、「前の月」2 回で「2026年 11月」、「今日の月へ」で「2026年 12月」。どれも小窓は開いたまま・値は替わらない", async ({
  page,
}) => {
  await openAt(page);
  await openField(page, "due_on");
  const month = pop(page).locator(".k-datefield-month [aria-live]");
  await pop(page).getByRole("button", { name: "次の月", exact: true }).click();
  await expect(month).toHaveText("2027年 1月");
  await pop(page).getByRole("button", { name: "前の月", exact: true }).click();
  await pop(page).getByRole("button", { name: "前の月", exact: true }).click();
  await expect(month).toHaveText("2026年 11月");
  await pop(page).getByRole("button", { name: "今日の月へ", exact: true }).click();
  await expect(month).toHaveText("2026年 12月");
  await expect(pop(page)).toBeVisible();
  await expect(out(page, "due_on")).toHaveText("2026-12-08");
});

test("K1436-UI-014 誤りと必須：支払期日の欄は「支払期日を入れてください」を欄の下に出し、引き金の縁は正本 error の色・必須の印「*」は読み上げに出ない（引き金の名前は「支払期日 日付を選ぶ」）。早見「明日」で決めると誤りが消え値 2026-12-03", async ({
  page,
}) => {
  await openAt(page);
  const f = field(page, "pay_on");
  await expect(f.locator(".k-err")).toHaveText("支払期日を入れてください");
  await expect(f).toHaveAttribute("data-invalid", "");
  expect(await trigger(page, "pay_on").evaluate((el) => getComputedStyle(el).borderTopColor)).toBe(
    await tokenRgb(page, "--k-error"),
  );
  await expect(f.locator(".k-req")).toHaveAttribute("aria-hidden", "true");
  await expect(trigger(page, "pay_on")).toHaveAccessibleName("支払期日 日付を選ぶ");
  await openField(page, "pay_on");
  await quick(page, "明日").click();
  await expect(pop(page)).toBeHidden();
  await expect(out(page, "pay_on")).toHaveText("2026-12-03");
  await expect(f.locator(".k-err")).toHaveCount(0);
});

test("K1436-UI-015 押す的の大きさ：引き金・早見・月の送り・日の升は高さ 24px 以上（幅 375 と 1440）", async ({
  page,
}) => {
  for (const w of [375, 1440]) {
    await openAt(page, w);
    expect((await rect(trigger(page, "due_on"))).height, `${w} 引き金`).toBeGreaterThanOrEqual(24);
    await openField(page, "due_on");
    const hs = await pop(page)
      .locator(".k-datefield-q, .k-datefield-nav, .k-datefield-day")
      .evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height));
    expect(hs.length, `${w} 数`).toBeGreaterThan(30);
    expect(Math.min(...hs), `${w} 最小`).toBeGreaterThanOrEqual(24);
  }
});

for (const w of [375, 768, 1440]) {
  test(`K1436-UI-016 幅 ${w}：開始日・期限の小窓を開いても頁が横にはみ出さない（scrollWidth − clientWidth が 0）`, async ({
    page,
  }) => {
    await openAt(page, w);
    for (const name of ["start_on", "due_on"]) {
      await openField(page, name);
      const over = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(over, name).toBe(0);
      await page.keyboard.press("Escape");
      await expect(pop(page)).toBeHidden();
    }
  });
}

test("K1436-UI-017 下絵 create-due-range-open（置き場 /dev/mock/v104-controls・持ち主 K-1436）：期限の小窓が開いた形で、間の帯は 12/04〜12/07 の 4 つ・12/03 は開始日の輪（data-other）・12/08 は選んだ丸（aria-pressed）・12/02 は今日（aria-current=date）", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const res = await page.goto("/dev/mock/v104-controls/create-due-range-open");
  expect(res?.status()).toBe(200);
  await expect(pop(page)).toBeVisible();
  const inRange = await pop(page)
    .locator(".k-datefield-day[data-range]")
    .evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
  expect(inRange).toEqual(["12月4日（金）", "12月5日（土）", "12月6日（日）", "12月7日（月）"]);
  await expect(day(page, "12月3日（木）")).toHaveAttribute("data-other", "true");
  await expect(day(page, "12月8日（火）")).toHaveAttribute("aria-pressed", "true");
  await expect(day(page, "12月2日（水）")).toHaveAttribute("aria-current", "date");
});
