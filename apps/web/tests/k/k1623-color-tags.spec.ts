// K-1623「状態・種別・優先度の色のタグを、一覧・詳細・選ぶ欄・探す帯で同じ形・同じ色にする」の画面の試験（実 Chrome・実装より先に積む）。
//   正の絵：/dev/mock/v1061-colors の v1061-colors-list・-detail・-select・-band（下絵 ticket-colors・2026-12-24 本人 OK）。
//   口は網の手前で差し替える（一覧は f7-list-mock.ts の mockMine・詳細は notion-detail-mock.ts の mockNotion・優先度は priorities-mock.ts）。
//   設定で色を変えた後の答え＝状態のマスタ（listTicketStages）と、一覧・詳細の参照の color_key を同じ色に替えて読み直す（設定の画面で色を選んで送る所は K-708 の試験が見る）。
//   色は画面の data-color と、正本のトークン（--k-pal-<鍵>-soft・-ink・-solid）から計算した値で比べる。固定の待ちは使わない
import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import { expectArrived } from "../_lib/arrive";
import { expectDisabled } from "../_lib/hydrated";
import { kList } from "../_lib/kselect";
import { band, field, stageChip, stages } from "./band-kit";
import { STAGE_DOING, TASK, mockMine } from "./f7-list-mock";
import { gate, item, open, rowsOf, views } from "./list-mock";
import { mockNotion, openNotion, propValue, props } from "./notion-detail-mock";
import { mockPriorities } from "./priorities-mock";
import { mockSettings } from "./settings-mock";

type Scheme = "light" | "dark";
interface Master {
  id: string;
  key: string | null;
  name: string;
  color_key: string;
}
const S_TODO = "55555555-0000-4000-8000-0000000000a1";
const S_DOING = "55555555-0000-4000-8000-0000000000a2";
const master = (doing: string): Master[] => [
  { id: S_TODO, key: "todo", name: "未着手", color_key: "teal-light" },
  { id: S_DOING, key: "doing", name: "作業中", color_key: doing },
  { id: "55555555-0000-4000-8000-0000000000a3", key: "hold", name: "保留", color_key: "gray" },
  { id: "55555555-0000-4000-8000-0000000000a4", key: null, name: "社内レビュー", color_key: "violet" },
  { id: "55555555-0000-4000-8000-0000000000a5", key: "done", name: "完了", color_key: "green" },
];

/** 色を持つマスタ（状態）の口。後から足した道すじが先に当たる */
async function answerStages(page: Page, now: () => Master[]): Promise<void> {
  await page.route(/\/api\/v1\/ticket_stages(\?|$)/, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ data: now(), meta: { limit: 50 } }),
    }),
  );
}

const tag = (scope: Page | Locator, name: string): Locator =>
  scope.locator(".k-color-tag").filter({ hasText: new RegExp(`^${name}$`) });

interface Shape {
  color: string | null;
  bg: string;
  ink: string;
  dot: string | null;
  height: number;
  radius: string;
  font: string;
  border: string;
}
/** タグの形と色（計算後の値） */
const shapeOf = (l: Locator): Promise<Shape> =>
  l.evaluate((el) => {
    const s = getComputedStyle(el);
    const dot = el.querySelector(".k-color-tag-dot");
    return {
      color: el.getAttribute("data-color"),
      bg: s.backgroundColor,
      ink: s.color,
      dot: dot ? getComputedStyle(dot).backgroundColor : null,
      height: el.getBoundingClientRect().height,
      radius: s.borderTopLeftRadius,
      font: s.fontSize,
      border: s.borderTopWidth,
    };
  });
/** 正本のトークンの値（色は rgb(…)・長さは px の字） */
const tokenOf = (page: Page, prop: "color" | "height" | "border-top-left-radius" | "font-size", name: string) =>
  page.evaluate(
    ([p, n]) => {
      const el = document.createElement("div");
      el.style.setProperty(p!, `var(${n})`);
      document.body.append(el);
      const v = getComputedStyle(el).getPropertyValue(p!);
      el.remove();
      return v;
    },
    [prop, name] as const,
  );
const lum = (rgb: string): number => {
  const [r, g, b] = (rgb.match(/[\d.]+/g) ?? []).slice(0, 3).map((x) => {
    const v = Number(x) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string): number => {
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m) as [number, number];
  return (x + 0.05) / (y + 0.05);
};

/** タグが 1 つの形（丸か印＋淡い地＋濃い字・線なし・高さ／角／字の大きさがトークンどおり・コントラスト 4.5 以上）で、鍵 color の色か */
async function expectTag(page: Page, l: Locator, color: string, why: string): Promise<void> {
  await expect(l, why).toBeVisible();
  await expect(l, why).toHaveAttribute("data-color", color);
  const s = await shapeOf(l);
  expect(s.bg, `${why} 地`).toBe(await tokenOf(page, "color", `--k-pal-${color}-soft`));
  expect(s.ink, `${why} 字`).toBe(await tokenOf(page, "color", `--k-pal-${color}-ink`));
  if (s.dot !== null) expect(s.dot, `${why} 丸`).toBe(await tokenOf(page, "color", `--k-pal-${color}-solid`));
  else await expect(l.locator("svg.k-color-tag-icon"), `${why} 印`).toHaveCount(1);
  expect(s.height, `${why} 高さ`).toBe(Number.parseFloat(await tokenOf(page, "height", "--k-c-color-tag-height")));
  expect(s.radius, `${why} 角`).toBe(await tokenOf(page, "border-top-left-radius", "--k-c-color-tag-radius"));
  expect(s.font, `${why} 字の大きさ`).toBe(await tokenOf(page, "font-size", "--k-c-color-tag-text"));
  expect(s.border, `${why} 線なし`).toBe("0px");
  expect(contrast(s.bg, s.ink), `${why} コントラスト`).toBeGreaterThanOrEqual(4.5);
}

/** 一覧を開く：1 行目は作業中・タスク。色は color() の今の値 */
async function openList(browser: Browser, scheme: Scheme, color: () => string): Promise<Page> {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, colorScheme: scheme });
  await mockMine(page, {
    rows: () => [
      item(1, {
        stage: { id: S_DOING, name: "作業中", key: "doing", color_key: color() },
        kind: { id: TASK, name: "タスク", color_key: "teal" },
      }),
    ],
  });
  await mockPriorities(page);
  await answerStages(page, () => master(color()));
  await open(page, "/tickets?view=all");
  await expect(rowsOf(page)).toHaveCount(1);
  return page;
}
/** 詳細を開く：状態は作業中・種別は請求・優先度は中 */
async function openDetail(browser: Browser, scheme: Scheme, color: () => string): Promise<Page> {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, colorScheme: scheme });
  const m = await mockNotion(page, {
    t: {
      stage: { id: S_DOING, key: "doing", name: "作業中", color_key: color() },
      kind: { id: "33333333-0000-4000-8000-0000000000a1", name: "請求", color_key: "brown" },
    },
  });
  await mockPriorities(page);
  await answerStages(page, () => master(color()));
  await openNotion(page);
  // 読み直しの答えも今の色にする
  m.t.stage = { id: S_DOING, key: "doing", name: "作業中", color_key: color() };
  return page;
}

for (const scheme of ["light", "dark"] as const) {
  test(`K1623-E2E-001 設定で「作業中」の色を藍から桃に変えて読み直す（${scheme}）：一覧の行・帯の札・詳細の状態・選ぶ欄の行が全部、藍から桃に変わる`, async ({
    browser,
  }) => {
    let color = "indigo";
    for (const next of ["indigo", "pink"]) {
      color = next;
      const list = await openList(browser, scheme, () => color);
      await expectTag(list, tag(rowsOf(list).first(), "作業中"), next, `${scheme} 一覧の行`);
      await expectTag(list, tag(stageChip(list, "作業中"), "作業中"), next, `${scheme} 帯の札`);
      await list.close();
      const detail = await openDetail(browser, scheme, () => color);
      await expectTag(detail, tag(propValue(detail, "状態"), "作業中"), next, `${scheme} 詳細の状態`);
      await props(detail).getByRole("combobox", { name: "状態", exact: true }).click();
      await expect(kList(detail)).toBeVisible();
      await expectTag(detail, tag(kList(detail), "作業中"), next, `${scheme} 選ぶ欄の今の行`);
      // ほかの行も状態のマスタの色（マスタは欄を開いたときに読む）
      await expectTag(detail, tag(kList(detail), "未着手"), "teal-light", `${scheme} 選ぶ欄のほかの行`);
      await expectTag(detail, tag(kList(detail), "完了"), "green", `${scheme} 選ぶ欄の完了の行`);
      await detail.close();
    }
  });

  test(`K1623-E2E-002 タグの形（${scheme}）：一覧・帯・選ぶ欄・詳細で、丸か印＋淡い地＋濃い字の同じ形（高さ・角・字の大きさがトークンどおり・線なし）・コントラスト 4.5 以上`, async ({
    browser,
  }) => {
    const list = await openList(browser, scheme, () => "indigo");
    const row = rowsOf(list).first();
    await expectTag(list, tag(row, "作業中"), "indigo", "一覧の状態");
    await expectTag(list, tag(row, "タスク"), "teal", "一覧の種別");
    for (const m of master("indigo"))
      await expectTag(list, tag(stageChip(list, m.name), m.name), m.color_key, `帯の札 ${m.name}`);
    // 帯の優先度の選ぶ欄：マスタの色（前の名前 danger・neutral は赤・灰）と向きの矢印
    await field(list, "優先度").click();
    await expect(kList(list)).toBeVisible();
    await expectTag(list, tag(kList(list), "高"), "red", "選ぶ欄の行 高");
    await expectTag(list, tag(kList(list), "中"), "amber", "選ぶ欄の行 中");
    await expectTag(list, tag(kList(list), "低"), "gray", "選ぶ欄の行 低");
    await kList(list).getByRole("option", { name: "高", exact: true }).click();
    await list.keyboard.press("Escape");
    await expect(kList(list)).toBeHidden();
    await expectTag(list, tag(field(list, "優先度"), "高"), "red", "選んだ値 高");
    await list.close();

    const detail = await openDetail(browser, scheme, () => "indigo");
    await expectTag(detail, tag(propValue(detail, "状態"), "作業中"), "indigo", "詳細の状態");
    await expectTag(detail, tag(propValue(detail, "種別"), "請求"), "brown", "詳細の種別");
    await expectTag(detail, tag(propValue(detail, "優先度"), "中"), "amber", "詳細の優先度");
    await detail.close();
  });
}

test("K1623-E2E-003 キーボードと読み上げ：どのタグも名前の字を持ち、丸と印は読み上げない。帯の札・選ぶ欄の読み上げの名前は名前の字だけ。帯の札はキーで押せて押した形になる", async ({
  browser,
}) => {
  const page = await openList(browser, "light", () => "indigo");
  const tags = page.locator(".k-color-tag");
  const n = await tags.count();
  expect(n).toBeGreaterThan(0);
  for (let i = 0; i < n; i++) {
    const t = tags.nth(i);
    await expect(t.locator(".k-color-tag-text")).not.toHaveText("");
    for (const mark of await t.locator(".k-color-tag-dot, svg").all())
      await expect(mark).toHaveAttribute("aria-hidden", "true");
  }
  // 帯の札：名前は状態の名前だけ。Tab で届き、Enter で押した形（押した印は見た目だけで読まない）
  const chip = band(page).getByRole("button", { name: "社内レビュー", exact: true });
  await band(page).getByRole("button", { name: "保留", exact: true }).focus();
  await page.keyboard.press("Tab");
  await expect(chip).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(chip).toHaveAttribute("aria-pressed", "true");
  await expect(band(page).getByRole("button", { name: "社内レビュー", exact: true })).toHaveCount(1);
  // 選ぶ欄：項目の読み上げの名前は前と同じ（名前の字だけ）
  await field(page, "優先度").focus();
  await page.keyboard.press("Enter");
  await expect(kList(page)).toBeVisible();
  for (const name of ["高", "中", "低"])
    await expect(kList(page).getByRole("option", { name, exact: true })).toHaveCount(1);
  await page.close();
});

// ---------------------------------------------------------------- 設定で変えて画面の中の移動で戻る・読めないとき・読む間
/** 状態のマスタの口を、now() が status を返す間はその断りで答える（返さなければ前の差し替えに任せる）。読んだ数を数える */
async function failStages(page: Page, now: () => number | null): Promise<{ reads: number }> {
  const seen = { reads: 0 };
  await page.route(/\/api\/v1\/ticket_stages(\?|$)/, (route) => {
    seen.reads += 1;
    const status = now();
    if (status === null) return route.fallback();
    return route.fulfill({
      status,
      contentType: "application/json",
      body: JSON.stringify({ error: "unavailable", code: "E-PAGE-003" }),
    });
  });
  return seen;
}
const menu = (page: Page): Locator => page.getByRole("navigation", { name: "メニュー", exact: true });
/** 左のメニューの「チケット」→ タブ「一覧」（どちらも画面の中のリンク） */
async function goList(page: Page): Promise<void> {
  await menu(page).getByRole("link", { name: "チケット", exact: true }).click();
  await expectArrived(page, (u) => u.pathname === "/tickets");
  await views(page).getByRole("link", { name: "一覧", exact: true }).click();
  await expectArrived(page, (u) => u.searchParams.get("view") === "all");
}

test("K1623-E2E-004 設定で「作業中」の名前と色を変え、ページを開き直さずにリンクで一覧へ戻る：帯の札は新しい名前と色（前の名前の札は無い）・状態の口は戻った時に 1 回だけ。続けて開いた作る面の状態の欄も新しい名前と色で、状態の口は増えない", async ({
  page,
}) => {
  await mockMine(page);
  await mockPriorities(page);
  const mk = await mockSettings(page);
  const edit = page.getByRole("button", { name: "作業中を直す", exact: true });
  await open(page, "/workspace/ticket-settings?tab=stages");
  await expect(edit).toBeVisible();
  // 開き直していない印：頁を読み直すと消える
  await page.evaluate(() => document.documentElement.setAttribute("data-k1623", "same"));
  await goList(page);
  await expectTag(page, tag(stageChip(page, "作業中"), "作業中"), "indigo", "変える前の帯の札");

  await page.evaluate(() => window.history.go(-2));
  await expectArrived(page, (u) => u.pathname === "/workspace/ticket-settings");
  await edit.click();
  await page.getByRole("textbox", { name: "名前", exact: true }).fill("進行中");
  await page.getByRole("radio", { name: "珊瑚", exact: true }).check();
  await page.getByRole("button", { name: "保存する", exact: true }).click();
  await expect(page.locator(".k-toast")).toContainText("状態「進行中」を保存しました");
  await expect(page.getByRole("button", { name: "進行中を直す", exact: true })).toBeVisible();
  const before = mk.count("stages");

  await goList(page);
  await expectTag(page, tag(stageChip(page, "進行中"), "進行中"), "coral", "変えた後の帯の札");
  await expect(stageChip(page, "作業中")).toHaveCount(0);
  await expect.poll(() => mk.count("stages")).toBe(before + 1);

  await menu(page).getByRole("button", { name: "チケットを作る", exact: true }).click();
  const stage = page.locator("#k-create-form").getByRole("combobox", { name: "状態", exact: true });
  await expect(stage).toBeEnabled();
  await stage.click();
  await expect(kList(page)).toBeVisible();
  await expectTag(page, tag(kList(page), "進行中"), "coral", "作る面の選ぶ欄の行");
  await expect(kList(page).getByRole("option", { name: "作業中", exact: true })).toHaveCount(0);
  await expect.poll(() => mk.count("stages")).toBe(before + 1);
  await expect(page.locator("html")).toHaveAttribute("data-k1623", "same");
});

for (const status of [503, 429] as const) {
  test(`K1623-E2E-005 状態のマスタが読めない（${status}）：帯に「状態を読めませんでした」と「もう一度読む」・URL の stage_id は押せない「指定あり」で見え、口へもそのまま送る。「もう一度読む」で札が出て、選んでいた状態が押した形になる`, async ({
    page,
  }) => {
    let down = true;
    const m = await mockMine(page);
    await mockPriorities(page);
    const seen = await failStages(page, () => (down ? status : null));
    await open(page, `/tickets?view=all&stage_id=${STAGE_DOING}`);
    await expect(rowsOf(page)).toHaveCount(3);
    await expect(stages(page)).toContainText("状態を読めませんでした");
    await expect(stages(page).getByRole("button")).toHaveText(["すべて", "指定あり", "完了以外", "もう一度読む"]);
    const chosen = stages(page).getByRole("button", { name: "指定あり", exact: true });
    await expectDisabled(chosen);
    await expect(chosen).toHaveAttribute("aria-pressed", "true");
    await expect.poll(() => m.listCalls.at(-1)?.get("stage_id")).toBe(STAGE_DOING);
    const reads = seen.reads;
    down = false;
    await stages(page).getByRole("button", { name: "もう一度読む", exact: true }).click();
    await expect(stageChip(page, "作業中")).toHaveAttribute("aria-pressed", "true");
    await expect(stages(page)).not.toContainText("状態を読めませんでした");
    await expect(chosen).toHaveCount(0);
    await expect.poll(() => seen.reads).toBe(reads + 1);
  });
}

for (const width of [1440, 375] as const) {
  test(`K1623-E2E-006 状態のマスタを読む間（幅 ${width}）：帯は空の札で場所を取り（押せる札は「すべて」「完了以外」だけ）、答えが来て 7 つの札が出ても「完了以外」の高さ方向の所と帯の高さが動かない`, async ({
    page,
  }) => {
    const wait = gate();
    await mockMine(page);
    await mockPriorities(page);
    await page.route(/\/api\/v1\/ticket_stages(\?|$)/, async (route) => {
      await wait.wait;
      await route.fallback();
    });
    await open(page, "/tickets?view=all", width);
    await expect(rowsOf(page)).toHaveCount(3);
    // 種別・担当者の名前は読めている（帯のほかの所は決まった形）
    await expect(field(page, "種別")).toBeEnabled();
    await expect(field(page, "担当者")).toBeEnabled();
    await expect(stages(page).locator(".k-filter-stage-wait")).toHaveCount(7);
    await expect(stages(page).getByRole("button")).toHaveText(["すべて", "完了以外"]);
    const at = async () => {
      const chip = (await stageChip(page, "完了以外").boundingBox())!;
      const box = (await band(page).boundingBox())!;
      return { chip: chip.y - box.y, height: box.height };
    };
    const before = await at();
    wait.open();
    await expect(stages(page).getByRole("button")).toHaveCount(9);
    await expect(stages(page).locator(".k-filter-stage-wait")).toHaveCount(0);
    const after = await at();
    expect(Math.abs(after.chip - before.chip), "「完了以外」の所").toBeLessThanOrEqual(1);
    expect(Math.abs(after.height - before.height), "帯の高さ").toBeLessThanOrEqual(1);
  });
}

test("K1623-E2E-007 詳細の状態の欄：マスタが読めなかった（503）ときはほかの行が灰のまま。欄を閉じて開き直すと読み直し、マスタの色になる", async ({
  browser,
}) => {
  const page = await openDetail(browser, "light", () => "indigo");
  let down = true;
  const seen = await failStages(page, () => (down ? 503 : null));
  const box = props(page).getByRole("combobox", { name: "状態", exact: true });
  await box.click();
  await expect(kList(page)).toBeVisible();
  await expect.poll(() => seen.reads).toBeGreaterThan(0);
  await expectTag(page, tag(kList(page), "完了"), "gray", "読めないときの完了の行");
  await page.keyboard.press("Escape");
  await expect(kList(page)).toBeHidden();
  down = false;
  await box.click();
  await expect(kList(page)).toBeVisible();
  await expectTag(page, tag(kList(page), "完了"), "green", "開き直した後の完了の行");
  await expectTag(page, tag(kList(page), "未着手"), "teal-light", "開き直した後の未着手の行");
  await page.close();
});
