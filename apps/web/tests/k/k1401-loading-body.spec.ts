// K-1401「読み込み中は棒にする（LoadingBody）」の見本の試験（実 Chrome）。見本は /dev/k/states の [data-sample="loading-body"]（この葉が足す）と
//   [data-sample="loading"]（積み石 BrandLoading のまま・K-1337 の見本）。UI-004 は正の絵 /dev/mock/v104-loading/v104-loading-knowledge（K-1404 が運ぶ・
//   段の全部の CI で両方がそろってから流れる）と本番の /knowledge の読み込み中を matchMock で比べる。行 ID は 11_tickets/K-1401.md の表と 1 対 1。
//   テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）
import { expect, test, type Page } from "@playwright/test";
import type { FidelityPair } from "../../../../scripts/ci/fidelity_compare.mjs";
import { loginAs, signupViaApi } from "../_lib/api";
import { mockKnowledge } from "./knowledge-mock";
import { matchMock } from "./stage2-match";

async function open(page: Page, width = 1440): Promise<void> {
  await page.route(/127\.0\.0\.1:38617/, (r) => r.fulfill({ status: 404, body: "" }));
  await page.setViewportSize({ width, height: 900 });
  expect((await page.goto("/dev/k/states"))?.status()).toBe(200);
}
const body = (page: Page) => page.locator('[data-sample="loading-body"] .k-page-loading-body');

test("K1401-UI-001 見本の棒：待たずに出る（時計を進めない）・棒は面の色（surface-variant）で角丸あり・透けだけが 1.6 秒で明滅・読み上げは「読み込んでいます…」", async ({
  page,
}) => {
  await open(page);
  await expect(body(page)).toBeVisible();
  await expect(body(page).getByRole("status")).toHaveText("読み込んでいます…");
  const bar = body(page).locator(".k-skel-bar").first();
  await expect(bar).toBeVisible();
  const s = await bar.evaluate((el) => {
    const c = getComputedStyle(el);
    const probe = document.createElement("span");
    probe.style.background = "var(--k-surface-variant)";
    el.parentElement!.appendChild(probe);
    const want = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return { bg: c.backgroundColor, want, name: c.animationName, dur: c.animationDuration, r: c.borderTopLeftRadius };
  });
  expect(s.bg).toBe(s.want);
  expect(s.name).toBe("k-skel-pulse");
  expect(s.dur).toBe("1.6s");
  expect(s.r).not.toBe("0px");
});

test("K1401-UI-002 動きを減らす設定：棒の明滅が止まる（animation-name none）・棒は見えたまま", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page);
  const bar = body(page).locator(".k-skel-bar").first();
  await expect(bar).toBeVisible();
  expect(await bar.evaluate((el) => getComputedStyle(el).animationName)).toBe("none");
});

for (const w of [375, 768, 1440] as const) {
  test(`K1401-UI-003 幅 ${w}：棒は行の中で縮み、横溢れ 0（scrollWidth - clientWidth）。積み石の見本（[data-sample=loading]）は今のまま（積み石 1 つ・字は待ってから）`, async ({
    page,
  }) => {
    await open(page, w);
    await expect(body(page)).toBeVisible();
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(over).toBe(0);
    const brand = page.locator('[data-sample="loading"]');
    await expect(brand.getByText("読み込んでいます…", { exact: true })).toBeVisible();
    await expect(brand.locator(".k-brand-loading")).toHaveCount(1);
    await expect(brand.locator(".k-skel-bar")).toHaveCount(0);
  });
}

// ---------------------------------------------------------------- 正の絵 v104-loading-knowledge と本番の突き合わせ
const pair = (name: string, sel: string, props: string[]): FidelityPair => ({
  name,
  role: name,
  canvas: sel,
  app: sel,
  props,
});
const BOX = ["width", "height", "x", "y"];
const LOAD_PAIRS: FidelityPair[] = [
  pair("tree-skel", ".k-f9-tree-skel", BOX),
  pair("card", ".k-f9-card", [...BOX, "background-color", "border-top-left-radius"]),
  pair("body", ".k-f9-card .k-page-loading-body", BOX),
  pair("bar", ".k-f9-card .k-skel-bar", [...BOX, "background-color", "border-top-left-radius"]),
  pair("status", ".k-f9-card [role='status']", ["texts"]),
  pair("stone", ".k-brand-loading", BOX),
];

test.describe("K-1401 正の絵との突き合わせ", () => {
  let owner: Awaited<ReturnType<typeof signupViaApi>>;
  test.beforeAll(async () => {
    owner = await signupViaApi("株式会社ENGINE BASE");
  });
  // 幅 1023 以下は木が引き出しで隠れ、下絵の描き終わりの目印（見出しか aside）が無いので、木が出る幅で比べる（375 の横溢れは UI-003・本文の箱は k682 kn-loading が比べる）
  for (const w of [1440, 1024] as const) {
    test(`K1401-UI-004 /knowledge の読み込み中（幅 ${w}）：木の棒・本文の箱・本文の棒（行 5）・読み上げの字が正の絵 v104-loading-knowledge と同じ位置と大きさと色。積み石は両方 0`, async ({
      browser,
    }) => {
      const { bad, rows } = await matchMock(
        browser,
        "v104-loading-knowledge",
        w,
        async (page) => {
          const mk = await mockKnowledge(page);
          mk.hold("tree");
          await page.setViewportSize({ width: w, height: 900 });
          await loginAs(page, owner.token);
          await page.goto("/knowledge");
          await expect(page.locator(".k-f9-card .k-page-loading-body")).toBeVisible();
          await expect(page.locator(".k-f9-card .k-skel-bar")).toHaveCount(5);
          await expect(page.locator(".k-brand-loading")).toHaveCount(0);
        },
        { base: "/dev/mock/v104-loading", pairs: LOAD_PAIRS },
      );
      expect(
        rows.filter((r) => r.prop === "当たった数").map((r) => r.part),
        "比べた役",
      ).toEqual(expect.arrayContaining(["tree-skel", "card", "body", "bar", "status"]));
      expect(bad, bad.join("\n")).toEqual([]);
    });
  }
});
