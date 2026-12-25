// K-1625「設定の色の選びを 16 色に・色見本を色のタグに」の画面の試験（実 Chrome）。
//   行 ID（K1625-E2E-…）は 11_tickets/K-1625.md の表と 1 対 1。下絵は /dev/mock/v1061-colors の v1061-colors-pick・-settings。
//   ログイン・外枠・役は本物（signupViaApi・loginAs）。設定の口は settings-mock.ts・priorities-mock.ts で網の手前で差し替え、
//   保存した色は同じ見本の値から、一覧（f7-list-mock.ts）と詳細（notion-detail-mock.ts・K-1623 のタグ）にも返す。
//   色の並びと名前は契約（packages/contracts/src/colors.ts）から読み、色の値は試験に写さない（同じ頁に鍵だけを付けた見本を置いて比べる）。
//   本人の Bridge（127.0.0.1:38617）は届かせない。固定の待ちは使わない
import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import { COLOR_KEYS, COLOR_NAMES, type ColorKey } from "../../../../packages/contracts/src/colors";
import { loginAs, signupViaApi } from "../_lib/api";
import { item, mockMine } from "./f7-list-mock";
import { open, overflowX, rowsOf } from "./list-mock";
import { mockNotion, openNotion, propValue } from "./notion-detail-mock";
import { P_HIGH, mockPriorities, type PMock } from "./priorities-mock";
import { K_BILL, S_WAIT, mockSettings, type SMock } from "./settings-mock";

const PATH = "/workspace/ticket-settings";
const THEMES = ["light", "dark"] as const;
type Theme = (typeof THEMES)[number];
type Tab = "stages" | "kinds" | "priorities";

let owner: Awaited<ReturnType<typeof signupViaApi>>;
test.beforeAll(async () => {
  owner = await signupViaApi("株式会社ENGINE BASE");
});

interface Settings {
  mk: SMock;
  pr: PMock;
}
async function openSettings(page: Page, tab: Tab, width = 1440, query = ""): Promise<void> {
  await page.setViewportSize({ width, height: width < 768 ? 812 : 900 });
  await loginAs(page, owner.token);
  await page.goto(`${PATH}?tab=${tab}${query}`);
}
async function settings(page: Page): Promise<Settings> {
  return { mk: await mockSettings(page), pr: await mockPriorities(page) };
}

const tag = (scope: Page | Locator, name: string): Locator =>
  scope.locator(".k-color-tag").filter({ hasText: new RegExp(`^${name}$`) });
const row = (page: Page, name: string): Locator => page.locator("li.k-f9s-stage").filter({ has: tagIn(page, name) });
/** 状態・優先度の一覧の行の頭のタグ */
const tagIn = (page: Page, name: string): Locator =>
  page.locator(".k-f9s-stage-row .k-color-tag").filter({ hasText: new RegExp(`^${name}$`) });
const colors = (scope: Page | Locator): Locator => scope.getByRole("group", { name: "色", exact: true });
const save = (scope: Page | Locator): Locator => scope.getByRole("button", { name: "保存する", exact: true });

/** その頁の今の見た目での、鍵の 3 つの色と、濃い色の上の字の色・選んだ輪の色 */
const paint = (page: Page, key: string) =>
  page.evaluate((k) => {
    const box = document.createElement("span");
    box.setAttribute("data-color", k);
    document.body.appendChild(box);
    const read = (v: string) => {
      box.style.color = `var(${v})`;
      return getComputedStyle(box).color;
    };
    const out = {
      solid: read("--k-tag-solid"),
      soft: read("--k-tag-soft"),
      ink: read("--k-tag-ink"),
      onSolid: read("--k-on-palette-solid"),
      ring: read("--k-primary"),
    };
    box.remove();
    return out;
  }, key);
async function expectTag(page: Page, l: Locator, key: ColorKey, why: string): Promise<void> {
  await expect(l, why).toBeVisible();
  await expect(l, why).toHaveAttribute("data-color", key);
  const p = await paint(page, key);
  await expect(l, `${why} 地`).toHaveCSS("background-color", p.soft);
  await expect(l, `${why} 字`).toHaveCSS("color", p.ink);
}

/** 16 色が並び、name を選ぶ。見え方のタグが、選んだ色で名前 shown になる */
async function choose(page: Page, box: Locator, key: ColorKey, shown: string): Promise<void> {
  const g = colors(box);
  await expect(g.getByRole("radio")).toHaveCount(16);
  for (const k of COLOR_KEYS) await expect(g.getByRole("radio", { name: COLOR_NAMES[k], exact: true })).toHaveCount(1);
  await g.getByRole("radio", { name: COLOR_NAMES[key], exact: true }).check();
  await expectTag(page, tag(g, shown), key, `見え方 ${shown}`);
}

/** 保存した色で、一覧と詳細に同じ色で出るか（K-1623 のタグ） */
async function expectEverywhere(browser: Browser, s: Settings, key: Readonly<Record<Tab, ColorKey>>): Promise<void> {
  await expect.poll(() => s.mk.stages.find((x) => x.id === S_WAIT)?.color_key).toBe(key.stages);
  await expect.poll(() => s.mk.kinds.find((x) => x.id === K_BILL)?.color_key).toBe(key.kinds);
  const stage = s.mk.stages.find((x) => x.id === S_WAIT)!;
  const kind = s.mk.kinds.find((x) => x.id === K_BILL)!;
  const refs = {
    stage: { id: stage.id, key: stage.key, name: stage.name, color_key: stage.color_key },
    kind: { id: kind.id, name: kind.name, color_key: kind.color_key },
  };

  const list = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await mockMine(list, { rows: () => [item(1, { ...refs, priority: "high" })] });
  await mockPriorities(list, { rows: s.pr.rows });
  await open(list, "/tickets?view=all");
  await expect(rowsOf(list)).toHaveCount(1);
  await expectTag(list, tag(rowsOf(list).first(), stage.name), key.stages, "一覧の状態");
  await expectTag(list, tag(rowsOf(list).first(), kind.name), key.kinds, "一覧の種別");
  await list.close();

  const detail = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const m = await mockNotion(detail, { t: refs });
  m.t.ticket = { ...m.t.ticket, kind_id: kind.id, priority: "high" };
  await mockPriorities(detail, { rows: s.pr.rows });
  await openNotion(detail);
  await expectTag(detail, tag(propValue(detail, "状態"), stage.name), key.stages, "詳細の状態");
  await expectTag(detail, tag(propValue(detail, "種別"), kind.name), key.kinds, "詳細の種別");
  await expectTag(detail, tag(propValue(detail, "優先度"), "高"), key.priorities, "詳細の優先度");
  await detail.close();
}

test("K1625-E2E-001 状態・種別・優先度の設定：16 色から選べ、選んだ色が見え方のタグに出る。保存すると送るのは選んだ鍵だけで、設定の一覧・チケットの一覧・詳細に同じ色で出る（T-19・T-20）", async ({
  page,
  browser,
}) => {
  const s = await settings(page);
  const key = { stages: "pink", kinds: "brown", priorities: "orange" } as const;

  await openSettings(page, "stages");
  await page.getByRole("button", { name: "先方の返事待ちを直す", exact: true }).click();
  const stageEdit = row(page, "先方の返事待ち").locator(".k-f9s-stage-edit");
  await choose(page, stageEdit, key.stages, "先方の返事待ち");
  await save(stageEdit).click();
  await expect.poll(() => s.mk.last("updateStage")?.body).toEqual({ color_key: key.stages });
  await expect(stageEdit).toHaveCount(0);
  await expectTag(page, tagIn(page, "先方の返事待ち"), key.stages, "設定の状態の一覧");

  await openSettings(page, "kinds", 1440, `&id=${K_BILL}`);
  const form = page.locator('form[aria-label="種別「請求」を直す"]');
  await expect(form).toBeVisible();
  await choose(page, form, key.kinds, "請求");
  await save(form).click();
  await expect.poll(() => s.mk.last("updateKind")?.body).toEqual({ color_key: key.kinds });
  await expectTag(page, tag(page.locator('ul[aria-label="種別"]'), "請求"), key.kinds, "設定の種別の一覧");

  await openSettings(page, "priorities");
  // 前の名前（danger・neutral）で届いた段も、今の鍵の色で見える
  await expectTag(page, tagIn(page, "高"), "red", "前の名前 danger");
  await expectTag(page, tagIn(page, "低"), "gray", "前の名前 neutral");
  await page.getByRole("button", { name: "高を直す", exact: true }).click();
  const prioEdit = row(page, "高").locator(".k-f9s-stage-edit");
  await expect(colors(prioEdit).getByRole("radio", { name: "赤", exact: true })).toBeChecked();
  await choose(page, prioEdit, key.priorities, "高");
  await save(prioEdit).click();
  await expect.poll(() => s.pr.last("update")).toMatchObject({ id: P_HIGH, body: { color_key: key.priorities } });
  await expect(prioEdit).toHaveCount(0);
  await expectTag(page, tagIn(page, "高"), key.priorities, "設定の優先度の一覧");

  await expectEverywhere(browser, s, key);
});

/** 明るい・暗いを切り替える（外枠の切り替えと同じ属性） */
const themed = (page: Page, theme: Theme) =>
  page.evaluate((t) => document.documentElement.setAttribute("data-theme", t), theme);

for (const theme of THEMES) {
  test(`K1625-E2E-002 色の選びの操作（${theme}）：矢印のキーで 16 色を順に動けて一周する・今の色だけに印と輪・色の名前が読み上げに出る・丸は濃い色に暗い印。1440 は 8 つずつの 2 段・320 は折り返して横にはみ出さない`, async ({
    page,
  }) => {
    await settings(page);
    await openSettings(page, "stages");
    await themed(page, theme);
    await page.getByRole("button", { name: "先方の返事待ちを直す", exact: true }).click();
    const g = colors(row(page, "先方の返事待ち").locator(".k-f9s-stage-edit"));
    const radio = (k: ColorKey) => g.getByRole("radio", { name: COLOR_NAMES[k], exact: true });
    // has の中は label から探すので、外側（g）を起点にした radio は渡さない（渡すと 1 つも当たらない）
    const cell = (k: ColorKey) =>
      g.locator("label").filter({ has: page.getByRole("radio", { name: COLOR_NAMES[k], exact: true }) });
    await expect(radio("amber")).toBeChecked();
    await radio("amber").focus();
    const from = COLOR_KEYS.indexOf("amber");
    for (let i = 1; i <= COLOR_KEYS.length; i++) {
      const k = COLOR_KEYS[(from + i) % COLOR_KEYS.length]!;
      await page.keyboard.press("ArrowRight");
      await expect(radio(k), COLOR_NAMES[k]).toBeFocused();
      await expect(radio(k), COLOR_NAMES[k]).toBeChecked();
      // 印と輪は今の色の 1 つだけ
      await expect(g.locator("label svg:visible")).toHaveCount(1);
      await expect(cell(k).locator("svg")).toBeVisible();
      const p = await paint(page, k);
      const dot = cell(k).locator(".k-color-swatch");
      await expect(dot, `${k} 丸`).toHaveCSS("background-color", p.solid);
      await expect(dot, `${k} 印`).toHaveCSS("color", p.onSolid);
      await expect(dot, `${k} 輪`).toHaveCSS("outline-style", "solid");
      await expect(dot, `${k} 輪`).toHaveCSS("outline-color", p.ring);
      await expectTag(page, tag(g, "先方の返事待ち"), k, `見え方 ${k}`);
    }
    // 名前は色の名前だけ（印は読み上げない）
    for (const svg of await g.locator("label svg").all()) await expect(svg).toHaveAttribute("aria-hidden", "true");

    const tops = () =>
      g.locator("label").evaluateAll((els) => {
        const ys = els.map((e) => Math.round(e.getBoundingClientRect().top));
        return [...new Set(ys)].map((y) => ys.filter((v) => v === y).length);
      });
    expect(await tops()).toEqual([8, 8]);
    await page.setViewportSize({ width: 320, height: 812 });
    await expect.poll(async () => (await tops()).length).toBeGreaterThan(2);
    expect(await overflowX(page)).toBeLessThanOrEqual(0);
  });
}

test("K1625-E2E-003 新しい鍵に移った既定の状態・種別（K-1620 の移し）が、設定の一覧でも直す欄でも同じ色に見える（藍にならない）", async ({
  page,
}) => {
  const s = await settings(page);
  // K-1620 の移しの後の値（packages/db/migrations/20261224130000_color_keys.sql）
  const stages: Readonly<Record<string, ColorKey>> = { 未着手: "gray", 作業中: "indigo", 保留: "brown", 完了: "green" };
  const kinds: Readonly<Record<string, ColorKey>> = {
    タスク: "teal",
    請求: "orange",
    問い合わせ: "red",
    不具合: "violet",
  };
  s.mk.stages = s.mk.stages.map((x) => ({ ...x, color_key: stages[x.name] ?? x.color_key }));
  s.mk.kinds = s.mk.kinds.map((x) => ({ ...x, color_key: kinds[x.name] ?? x.color_key }));

  await openSettings(page, "stages");
  for (const [name, key] of Object.entries(stages)) {
    await expectTag(page, tagIn(page, name), key, `状態 ${name}`);
    await page.getByRole("button", { name: `${name}を直す`, exact: true }).click();
    const edit = row(page, name).locator(".k-f9s-stage-edit");
    await expect(colors(edit).getByRole("radio", { name: COLOR_NAMES[key], exact: true })).toBeChecked();
    await edit.getByRole("button", { name: "やめる", exact: true }).click();
    await expect(edit).toHaveCount(0);
  }

  await openSettings(page, "kinds");
  const list = page.locator('ul[aria-label="種別"]');
  for (const [name, key] of Object.entries(kinds)) {
    await expectTag(page, tag(list, name), key, `種別 ${name}`);
    await list.getByRole("link", { name: new RegExp(`^${name}`) }).click();
    const form = page.locator(`form[aria-label="種別「${name}」を直す"]`);
    await expect(colors(form).getByRole("radio", { name: COLOR_NAMES[key], exact: true })).toBeChecked();
    await expectTag(page, tag(colors(form), name), key, `種別の見え方 ${name}`);
  }
});
