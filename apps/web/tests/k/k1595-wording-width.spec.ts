// K-1595「節目 → マイルストーン、会社が足す項目 → 追加項目」で字が長くなった所の画面の試験（実 Chrome・幅 320 と 375）。
//   行 ID は 11_tickets/K-1595.md の行の表（K1595-UI-001〜004）。見るのは「折れない（1 行）・隠れない（列と画面の中）」だけ。
//   色・字・並びはそれぞれの葉の試験（K-707・K-1460・K-1153・K-1446）が見る。口は網の手前で差し替える（各葉の道具をそのまま使う）。
//   固定の待ちは使わない。テストはチケットと一緒に書き、実装中は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）
import { expect, test, type Locator, type Page } from "@playwright/test";
import { loginAs, signupViaApi } from "../_lib/api";
import { band, field } from "./band-kit";
import { loaded, mockCreate, openCreate } from "./create-mock";
import { mockMine } from "./f7-list-mock";
import { open as openList, rowsOf } from "./list-mock";
import { mockPriorities } from "./priorities-mock";
import { mockSettings } from "./settings-mock";

const NARROW = [320, 375] as const;
const TABS = ["種別", "状態", "優先度", "マイルストーン", "追加項目"] as const;
const overflowX = (p: Page) =>
  p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** 字の箱の形：字が占める行の数（字の矩形の上の端の種類）・字の右の端・箱の左右の端 */
const shape = (l: Locator) =>
  l.evaluate((el) => {
    const r = document.createRange();
    r.selectNodeContents(el);
    const rects = [...r.getClientRects()].filter((x) => x.width > 0 && x.height > 0);
    const box = el.getBoundingClientRect();
    // 印（svg）と字は同じ行でも上の端が少し違うので、行は「下の端が前の矩形の上の端より下に始まるか」で数える
    const sorted = rects.map((x) => ({ top: x.top, bottom: x.bottom })).sort((a, b) => a.top - b.top);
    let lines = 0;
    let bottom = -Infinity;
    for (const x of sorted) {
      if (x.top >= bottom - 1) lines += 1;
      bottom = Math.max(bottom, x.bottom);
    }
    return {
      lines,
      textLeft: Math.min(...rects.map((x) => x.left)),
      textRight: Math.max(...rects.map((x) => x.right)),
      left: box.left,
      right: box.right,
    };
  });

/** 1 行で、字が自分の箱（列）の中に収まっている */
async function expectOneLineInside(l: Locator, what: string): Promise<void> {
  await expect(l, what).toBeVisible();
  const s = await shape(l);
  expect(s.lines, `${what}：字が 1 行`).toBe(1);
  expect(s.textLeft, `${what}：字の左の端が箱の中`).toBeGreaterThanOrEqual(s.left - 1);
  expect(s.textRight, `${what}：字の右の端が箱の中`).toBeLessThanOrEqual(s.right + 1);
}

let owner: Awaited<ReturnType<typeof signupViaApi>>;
test.beforeAll(async () => {
  owner = await signupViaApi("株式会社ENGINE BASE");
});

for (const w of NARROW) {
  test(`K1595-UI-001 チケットの設定 幅 ${w}：タブ 5 つ（種別・状態・優先度・マイルストーン・追加項目）が全部、横に送らずにタブの並びの中に見え、どれも 1 行。頁の横溢れ 0`, async ({
    page,
  }) => {
    await mockSettings(page);
    await page.setViewportSize({ width: w, height: 812 });
    await loginAs(page, owner.token);
    await page.goto("/workspace/ticket-settings");
    const list = page.locator(".k-f9s-page").getByRole("tablist");
    await expect(list).toBeVisible();
    const lb = (await list.boundingBox())!;
    for (const name of TABS) {
      const tab = list.getByRole("tab", { name, exact: true });
      await expectOneLineInside(tab, `タブ「${name}」`);
      const b = (await tab.boundingBox())!;
      expect(b.x, `タブ「${name}」の左の端が並びの中`).toBeGreaterThanOrEqual(lb.x - 1);
      expect(b.x + b.width, `タブ「${name}」の右の端が並びの中`).toBeLessThanOrEqual(lb.x + lb.width + 1);
      expect(b.x + b.width, `タブ「${name}」の右の端が画面の中`).toBeLessThanOrEqual(w);
    }
    expect(
      await list.evaluate((el) => el.scrollWidth - el.clientWidth),
      "タブの並びは横に送らない",
    ).toBeLessThanOrEqual(1);
    expect(await overflowX(page)).toBeLessThanOrEqual(0);
  });

  test(`K1595-UI-002 チケットを作る 幅 ${w}：属性の並びの行「マイルストーン」の名前（印と字）が 1 行で、名前の列の中に収まる（値の列に掛からない）。頁の横溢れ 0`, async ({
    page,
  }) => {
    await mockCreate(page);
    await openCreate(page, w);
    await loaded(page);
    const row = page.locator('section.k-props .k-prop-row[data-prop="milestone"]');
    const name = row.locator(".k-prop-name");
    await expect(name).toContainText("マイルストーン");
    await expectOneLineInside(name, "行「マイルストーン」の名前");
    const nb = (await name.boundingBox())!;
    const vb = (await row.locator(".k-prop-value").boundingBox())!;
    expect(nb.x + nb.width, "名前の箱の右の端は値の列の左の端まで").toBeLessThanOrEqual(vb.x + 1);
    expect(vb.width, "値の列が残っている（押せる幅）").toBeGreaterThanOrEqual(96);
    expect(await overflowX(page)).toBeLessThanOrEqual(0);
  });

  test(`K1595-UI-003 詳細の右のパネルの項目の並び（下絵 f4v2-detail-item-edit）幅 ${w}：項目名「マイルストーン」が 1 行で、項目名の列の中に収まる`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: w, height: 812 });
    expect((await page.goto("/dev/mock/f4v2/f4v2-detail-item-edit"))?.status()).toBe(200);
    const dt = page.locator("dl.k-detail-fields dt").filter({ hasText: /^マイルストーン$/ });
    await expect(dt).toHaveCount(1);
    await expectOneLineInside(dt, "項目名「マイルストーン」");
  });

  test(`K1595-UI-004 一覧の検索条件の帯 幅 ${w}：項目名「マイルストーン」と「AI に任せている」が 1 行で、選ぶ欄に掛からない（項目名の右の端 ≦ 選ぶ欄の左の端）`, async ({
    page,
  }) => {
    await mockMine(page);
    await mockPriorities(page, {});
    await openList(page, "/tickets?view=all", w);
    await expect(rowsOf(page)).toHaveCount(3);
    await expect(band(page)).toBeVisible();
    for (const name of ["マイルストーン", "AI に任せている"]) {
      const box = field(page, name);
      // has の中は外側の欄から探すので、帯（region）を起点にした box は渡さない（渡すと 1 つも当たらない）
      const label = band(page)
        .locator('.k-kselect[data-size="bar"]')
        .filter({ has: page.getByRole("combobox", { name, exact: true }) })
        .locator(".k-label");
      await expect(label, name).toHaveText(name);
      const s = await shape(label);
      expect(s.lines, `項目名「${name}」が 1 行`).toBe(1);
      const bb = (await box.boundingBox())!;
      expect(s.textRight, `項目名「${name}」の右の端が選ぶ欄の左の端まで`).toBeLessThanOrEqual(bb.x + 1);
    }
  });
}
