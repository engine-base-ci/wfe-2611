// K-1630「箱・窓の中に置く読み込み中の表示を、部品の置き方 1 つにそろえる」の画面の試験（実 Chrome）。
//   K-1576 は頁の道（外枠の本文 #k-main）だけを測っていた。ここは本文の外に出る窓（右の窓・中央の窓）と、
//   見え方のタブの中の箱（カレンダー・ガント）を、口の答えを止めたまま開いて、同じ測り方（loading-kit.ts）で測る。
//   見ること（K-1576 と同じ決まり＋枠の重なり）：
//     ・共通の部品（.k-page-loading-body）が出ている・置かれた所の幅いっぱい（差 1px 以内）
//     ・上との間が ABOVE の中・左右の間が SIDE 以上（窓の端・箱の枠線・道具の帯にくっつかない）
//     ・枠が二重でない（棒の箱と、置く側の箱の両方が枠線を持たない）
//   読み込み中の作り方は K-1576 と同じ（外枠・役・ログインの口は通し、頁のデータの口の GET に答えない）。
//   詳細を読む間の窓だけは、番号を引く口（一覧の口 q=<番号>）に 1 行を答えて、詳細の口で止める。
//   ログインと外枠は本物。固定の待ちは使わない。行 ID は 11_tickets/K-1630.md の表と 1 対 1。
import { expect, test, type Page } from "@playwright/test";
import { API, loginAs, setupDone, signupViaApi } from "../_lib/api";
import { measureFrames, measureLoading, type LoadingMeasure } from "./loading-kit";

/** 正しい形の uuid（画面は口を呼ぶ前に uuid を確かめる・D-129.42）。在っても無くてもよい：詳細の口は止める */
const ID = "0193c5a0-0000-7000-8000-00000000aaaa";
const NUMBER = "EG-101";
/** K-1576 と同じ決まり（k1576-loading-placement.spec.ts の ABOVE・sideMin） */
const ABOVE = { min: 12, max: 24 } as const;
const sideMin = (width: number) => (width >= 768 ? 16 : 12);
const WIDTHS = [1440, 375] as const;
const PEEK = '[role="dialog"].k-peek';
const MAIN = "#k-main";
const PLACES = ["side", "center"] as const;
type PeekPlace = (typeof PLACES)[number];
const peekPath = (place: PeekPlace) => `/tickets?view=all&open=${NUMBER}${place === "center" ? "&peek=center" : ""}`;

/** 頁のデータの口を止める（答えない）。外枠・役・ログインの口は通す。
 *  found：番号を引く口（一覧の口 q=<番号>）にだけ 1 行を答える（窓が詳細を読み始める） */
async function hold(page: Page, found = false): Promise<void> {
  await page.route(/127\.0\.0\.1:38617/, (route) => route.fulfill({ status: 404, body: "" }));
  await page.route(`${API}/**`, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const frame = /^\/api\/auth-ext\/(me|setup-state)$|^\/api\/v1\/shell$|^\/api\/auth\//.test(url.pathname);
    if (req.method() !== "GET" || frame) return route.continue();
    if (found && url.pathname === "/api/v1/tickets" && url.searchParams.get("q") === NUMBER) {
      const origin = req.headers()["origin"];
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        headers: origin ? { "access-control-allow-origin": origin, "access-control-allow-credentials": "true" } : {},
        body: JSON.stringify({
          data: [{ id: ID, number: NUMBER, title: "読み込み中を測るチケット" }],
          meta: { next_cursor: null },
        }),
      });
    }
    // 答えない（読み込み中のまま）
  });
}

/** 囲い root の中に読み込み中の部品が出て、位置が動かなくなるまで待ってから測る */
async function settle(page: Page, root: string): Promise<LoadingMeasure> {
  await expect(page.locator(`${root} .k-page-loading-body[aria-busy="true"]`).first()).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  let last = "";
  let m = await measureLoading(page, root);
  await expect
    .poll(async () => {
      const prev = last;
      m = await measureLoading(page, root);
      last = JSON.stringify(m);
      return prev === last;
    })
    .toBe(true);
  return m;
}

/** 測った値が決まりの中かを見る（置かれ方は K-1576 と同じ決まり・枠の重なりは K-1630） */
async function check(page: Page, where: string, width: number, root: string, only?: number): Promise<void> {
  const m = await settle(page, root);
  expect(m.main, `${where}：測る囲い（${root}）が無い（いまの道 ${m.url}）`).toBe(true);
  expect(m.brand, `${where}：積み石を使っている`).toBe(0);
  expect(m.strayBoxes, `${where}：共通の部品（LoadingBody）を通さない棒の箱がある`).toBe(0);
  expect(m.bodies.length, `${where}：読み込み中の部品（.k-page-loading-body）が出ていない`).toBeGreaterThanOrEqual(1);
  if (only !== undefined) expect(m.bodies.length, `${where}：読み込み中の部品の数`).toBe(only);
  for (const [i, b] of m.bodies.entries()) {
    const at = `${where} の ${i + 1} つ目（${b.shape}・親 ${b.parent}）`;
    expect(Math.abs(b.slack), `${at}：置かれた所の幅いっぱいでない（差 ${b.slack}px）`).toBeLessThanOrEqual(1);
    expect(b.above, `${at}：上との間 ${b.above}px が狭い（上にくっつく）`).toBeGreaterThanOrEqual(ABOVE.min);
    expect(b.above, `${at}：上との間 ${b.above}px が広い`).toBeLessThanOrEqual(ABOVE.max);
    expect(b.left, `${at}：左との間 ${b.left}px が狭い（端にくっつく）`).toBeGreaterThanOrEqual(sideMin(width));
    expect(b.right, `${at}：右との間 ${b.right}px が狭い（端にくっつく）`).toBeGreaterThanOrEqual(sideMin(width));
  }
  const frames = await measureFrames(page, root);
  expect(frames.length, `${where}：枠を読んだ部品の数`).toBe(m.bodies.length);
  for (const [i, f] of frames.entries())
    expect(
      f.framed && f.holders.length > 0,
      `${where} の ${i + 1} つ目：枠が二重（棒の箱が枠線を持ち、置く側 ${f.holders.join("・")} も枠線を持つ）`,
    ).toBe(false);
}

test.describe("K-1630 箱・窓の中の読み込み中の置かれ方", () => {
  // 試験ごとに別の人で入る（K-1576 と同じ訳：止めたままの要求が閉じる途中に届くと、その人のセッションが閉じられる）
  let token = "";
  test.beforeEach(async () => {
    const u = await signupViaApi();
    await setupDone(u);
    token = u.token;
  });

  for (const place of PLACES)
    test(`K1630-UI-001 ${place === "side" ? "右の窓" : "中央の窓"}（番号を引く間）：幅 1440・375 で、窓の中の共通の部品が幅いっぱい・上と左右の端にくっつかない・枠が二重でない`, async ({
      page,
    }) => {
      await loginAs(page, token);
      await hold(page);
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: width < 768 ? 812 : 900 });
        await page.goto(peekPath(place));
        await expect(page.locator(PEEK)).toHaveAttribute("data-place", place);
        await check(page, `窓 ${place}（番号を引く間）幅 ${width}`, width, PEEK, 1);
      }
    });

  for (const place of PLACES)
    test(`K1630-UI-002 ${place === "side" ? "右の窓" : "中央の窓"}（詳細を読む間）：幅 1440・375 で、窓の中の共通の部品が幅いっぱい・上と左右の端にくっつかない・枠が二重でない`, async ({
      page,
    }) => {
      await loginAs(page, token);
      await hold(page, true);
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: width < 768 ? 812 : 900 });
        // 詳細の口（GET /api/v1/tickets/<id>）を呼んだ＝番号を引き終えて、窓の中身が詳細の読み込み中に替わった
        const asked = page.waitForRequest(
          (r) => r.method() === "GET" && new URL(r.url()).pathname === `/api/v1/tickets/${ID}`,
        );
        await page.goto(peekPath(place));
        await asked;
        await expect(page.locator(PEEK)).toHaveAttribute("data-place", place);
        await check(page, `窓 ${place}（詳細を読む間）幅 ${width}`, width, PEEK, 1);
      }
    });

  test("K1630-UI-003 カレンダー（/tickets?view=calendar）：幅 1440・375 で、月の箱の中の共通の部品が幅いっぱい・道具の帯と箱の枠線にくっつかない・枠が二重でない", async ({
    page,
  }) => {
    await loginAs(page, token);
    await hold(page);
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: width < 768 ? 812 : 900 });
      await page.goto("/tickets?view=calendar");
      await expect(page.getByRole("group", { name: "カレンダーの道具", exact: true })).toBeVisible();
      await expect(page.locator(`${MAIN} .k-f7-calendar-card .k-page-loading-body[aria-busy="true"]`)).toHaveCount(1);
      await check(page, `カレンダー 幅 ${width}`, width, MAIN);
    }
  });

  test("K1630-UI-004 ガント（/tickets?view=gantt）：幅 1440 で、ガントの箱の中の共通の部品が幅いっぱい・道具の帯と箱の枠線にくっつかない・枠が二重でない", async ({
    page,
  }) => {
    await loginAs(page, token);
    await hold(page);
    // 幅 767 以下はガントを出さない頁（読み込み中が無い）なので、広い幅だけを測る
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/tickets?view=gantt");
    await expect(page.getByRole("group", { name: "ガントの道具", exact: true })).toBeVisible();
    await expect(page.locator(`${MAIN} .k-f7-gantt-card .k-page-loading-body[aria-busy="true"]`)).toHaveCount(1);
    await check(page, "ガント 幅 1440", 1440, MAIN);
  });
});
