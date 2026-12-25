// K-1623「状態・種別・優先度の色のタグを、一覧・詳細・選ぶ欄・探す帯で同じ形・同じ色にする」の画面の試験（実 Chrome・実装より先に積む）。
//   正の絵：/dev/mock/v1061-colors の v1061-colors-list・-detail・-select・-band（下絵 ticket-colors・2026-12-24 本人 OK）。
//   口は網の手前で差し替える（一覧は f7-list-mock.ts の mockMine・詳細は notion-detail-mock.ts の mockNotion・優先度は priorities-mock.ts）。
//   設定で色を変えた後の答え＝状態のマスタ（listTicketStages）と、一覧・詳細の参照の color_key を同じ色に替えて読み直す（設定の画面で色を選んで送る所は K-708 の試験が見る）。
//   色は画面の data-color と、正本のトークン（--k-pal-<鍵>-soft・-ink・-solid）から計算した値で比べる。固定の待ちは使わない
import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import { kList } from "../_lib/kselect";
import { band, field, stageChip } from "./band-kit";
import { TASK, mockMine } from "./f7-list-mock";
import { item, open, rowsOf } from "./list-mock";
import { mockNotion, openNotion, propValue, props } from "./notion-detail-mock";
import { mockPriorities } from "./priorities-mock";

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
