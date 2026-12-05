// K-1485「【v1.0.4・改修】帯の置き場の正をキャンバス TicketDetail から下絵 v104-notion-bands に移す（案 A・D-128.200）」の試験。
//   正の絵：/dev/mock/v104-notion-bands の 7 状態（帯は本番の部品 ApproveBand・DelegateBand そのまま・K-1454 の並びの属性の下）。
//   本番の詳細は前からの道具 FIDELITY_STATES（tests/_lib/fidelity-states.ts の band-*）でその状態にして開く（キャンバスと比べていた時と同じ整え方）。
//   比べる値：帯の箱の左の端（x）・幅・属性の並び（section.k-props）の下の端から帯の箱の上の端までの間（±2px）。色・線・角丸・字は K-227・K-228 の試験が見る。
//   行 ID は 11_tickets/K-1485.md の表と 1 対 1。試験は書いた後に変えない（D-128.125）
import { expect, test, type Locator, type Page } from "@playwright/test";
import { FIDELITY_STATES } from "../_lib/fidelity-states";

const BASE = "/dev/mock/v104-notion-bands";
const WIDTHS = [1440, 375] as const;
const TOLERANCE = 2;

interface BandCase {
  row: string;
  id: string;
  state: string;
  band: string;
  title: string;
}

// 帯のセレクタは前の fidelity.json の組（band-*）の app と同じ
const APPROVE = 'section[aria-label="承認と実行"]';
const DELEGATE = 'section[aria-label="AI に任せる"]';
// prettier-ignore
const CASES: readonly BandCase[] = [
  { row: "K1485-UI-002", id: "v104-band-approval", state: "band-approval", band: `${APPROVE} [role="status"].k-band`, title: "あなたの承認を待っています" },
  { row: "K1485-UI-003", id: "v104-band-running", state: "band-running", band: `${DELEGATE} [role="status"].k-band`, title: "山田のAI が作っています" },
  { row: "K1485-UI-004", id: "v104-band-failed", state: "band-failed", band: `${DELEGATE} [role="alert"].k-band`, title: "山田のAI が止まりました" },
  { row: "K1485-UI-005", id: "v104-band-before", state: "band-before", band: `${DELEGATE} [role="status"].k-band`, title: "AI に任せる" },
  { row: "K1485-UI-006", id: "v104-band-confirm-done", state: "band-confirm-done", band: `${APPROVE} [role="status"].k-band`, title: "完了の条件を確かめて完了にしてください" },
  { row: "K1485-UI-007", id: "v104-band-done", state: "band-done", band: `${APPROVE} [role="status"].k-band`, title: "完了しました（高本・11/02 10:48）" },
  { row: "K1485-UI-008", id: "v104-band-delegated", state: "band-delegated", band: `${DELEGATE} [role="status"].k-band`, title: "山田のAI に任せました。" },
];

interface Place {
  x: number;
  width: number;
  gap: number;
}

const firstVisible = (page: Page, sel: string): Locator => page.locator(sel).filter({ visible: true }).first();

/** 帯の箱の左の端・幅と、属性の並びの下の端から帯の上の端までの間 */
async function placeOf(page: Page, c: BandCase): Promise<Place> {
  const band = firstVisible(page, c.band);
  await expect(band.locator("h3")).toHaveText(c.title);
  const props = firstVisible(page, "section.k-props");
  await expect(props).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const b = await band.evaluate((e) => e.getBoundingClientRect().toJSON() as DOMRect);
  const p = await props.evaluate((e) => e.getBoundingClientRect().toJSON() as DOMRect);
  return { x: b.x, width: b.width, gap: b.y - p.bottom };
}

/** 口を呼ばない：網の手前で /api/ を 599・本人の Bridge（127.0.0.1:38617）は 404。呼ばれた口を数えて返す */
async function guard(page: Page): Promise<string[]> {
  const calls: string[] = [];
  await page.route(/127\.0\.0\.1:38617/, (route) => route.fulfill({ status: 404, body: "" }));
  await page.route(/\/api\//, (route) => {
    calls.push(`${route.request().method()} ${new URL(route.request().url()).pathname}`);
    return route.fulfill({ status: 599, body: "" });
  });
  return calls;
}

async function openMock(page: Page, id: string, width: number): Promise<void> {
  await page.setViewportSize({ width, height: width === 375 ? 812 : 900 });
  const res = await page.goto(`${BASE}/${id}`);
  expect(res?.status(), `${id} を開けない`).toBe(200);
  await expect(page.locator(`[data-mock="${id}"]`)).toBeVisible();
}

const overflowX = (page: Page): Promise<number> =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test("K1485-UI-001 下絵の置き場の 7 状態は、幅 1440 と 375 のどちらでも帯の題が出て、口を 1 本も呼ばず（/api/ は 599 で数えて 0）、横溢れ 0", async ({
  page,
}) => {
  const calls = await guard(page);
  for (const c of CASES) {
    for (const w of WIDTHS) {
      await openMock(page, c.id, w);
      await expect(firstVisible(page, c.band).locator("h3")).toHaveText(c.title);
      await expect(firstVisible(page, "section.k-props")).toBeVisible();
      await expect.poll(() => overflowX(page), `${c.id} 幅 ${w} の横溢れ`).toBe(0);
    }
  }
  await expect.poll(() => calls).toEqual([]);
});

for (const c of CASES) {
  test(`${c.row} ${c.id}：本番の詳細（${c.state}）の帯の左の端・幅・属性の並びの下からの間が、幅 1440 と 375 で下絵と同じ（±${TOLERANCE}px）`, async ({
    browser,
  }) => {
    for (const w of WIDTHS) {
      const vp = { width: w, height: w === 375 ? 812 : 900 };
      const mock = await browser.newPage({ viewport: vp, colorScheme: "light", reducedMotion: "reduce" });
      await guard(mock);
      await openMock(mock, c.id, w);
      const want = await placeOf(mock, c);
      await mock.close();

      const app = await browser.newPage({ viewport: vp, colorScheme: "light", reducedMotion: "reduce" });
      await FIDELITY_STATES[c.state]!(app, "/tickets/{ticket}");
      const got = await placeOf(app, c);
      await app.close();

      for (const k of ["x", "width", "gap"] as const)
        expect(Math.abs(got[k] - want[k]), `幅 ${w} の ${k}：下絵 ${want[k]} ／ 本番 ${got[k]}`).toBeLessThanOrEqual(
          TOLERANCE,
        );
    }
  });
}
