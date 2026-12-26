// K-1960「PC と使った量の 5 時間の枠をパーセントで出す」の画面の試験（実 Chrome・行 ID は 11_tickets/K-1960.md の表と 1 対 1）。
//   口は網の手前で差し替える（土台は K-1512 の k1512-connect-pc-kit.ts。使った量の口 GET /api/v1/me/usage だけをこの試験が足す）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Page } from "@playwright/test";
import { BODY, WAIT, checking, mac, mockApi, msg, open, pill } from "./k1512-connect-pc-kit";

// 時刻の書き方が日本時間を明示しているかを見るため、ブラウザの時間帯は日本でない所にする
test.use({ timezoneId: "UTC" });

type Reply = { status: number; body: unknown };
/** 使った量の口を差し替える（後から足した道が先に当たる）。呼ばれた回数を返す */
async function usageApi(page: Page, reply: () => Reply) {
  const calls = { n: 0 };
  await page.route(/\/api\/v1\/me\/usage$/, async (route) => {
    calls.n += 1;
    const r = reply();
    await route.fulfill({ status: r.status, contentType: "application/json", body: JSON.stringify(r.body) });
  });
  return calls;
}
const inMin = (min: number) => new Date(Date.now() + min * 60_000).toISOString();
// 見た時刻は 1 回だけ読む（1 つの文で時刻を 2 回読まない・K-1358）
const SEEN = new Date().toISOString();
const win = (percent: number | null, resets_at: string | null) => ({
  percent,
  resets_at,
  observed_at: percent === null ? null : SEEN,
});
const answer = (five: ReturnType<typeof win>, week = win(null, null)): Reply => ({
  status: 200,
  body: {
    data: {
      five_hour: five,
      week,
      month: win(null, null),
      by_workspace: [],
      notify_at_percent: 80,
      on_exhausted: "wait",
    },
  },
});
const usage = (page: Page) => page.locator(`${BODY} .k-pc-usage`);
const box = (page: Page, title: string) => usage(page).locator(":scope > div", { hasText: title });

test("K1960-UI-001 5 時間の枠に値が在る：「いま 32% ・ HH:MM にまた満ちる」（日本時間）と、長さ 32% の帯が出る。今月は数も帯の長さも出ない", async ({
  page,
}) => {
  await mockApi(page, [mac()]);
  const at = inMin(90);
  const calls = await usageApi(page, () => answer(win(32, at), win(41, inMin(3000))));
  await open(page);
  await expect(pill(page)).toHaveText("使える");
  const five = box(page, "5 時間の枠");
  await expect(five.locator(".k-pc-usage-desc")).toHaveText(/^いま 32% ・ (\d\d\/\d\d )?\d\d:\d\d にまた満ちる$/, WAIT);
  const hhmm = new Intl.DateTimeFormat("ja-JP", {
    timeZone: "Asia/Tokyo",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(at));
  await expect(five.locator(".k-pc-usage-desc")).toContainText(`${hhmm} にまた満ちる`);
  const bar = five.locator("progress.k-pc-meter");
  await expect(bar).toHaveAttribute("value", "32");
  await expect(bar).toHaveAttribute("max", "100");
  await expect(bar).toHaveAccessibleName("5 時間の枠 32%");
  const month = box(page, "今月");
  expect(await month.innerText()).not.toMatch(/\d+\s*%/);
  await expect(month.locator("progress")).toHaveCount(0);
  expect(Math.round((await month.locator(".k-pc-bar > span").boundingBox())?.width ?? 0)).toBe(0);
  // 週の枠の値は箱に出さない（枠の呼び方は決める人の決め待ち）
  await expect(usage(page)).not.toContainText("41%");
  await expect.poll(() => calls.n).toBe(1);
});

test("K1960-UI-002 値が無い人（percent が null）：今までどおり数も帯の長さも出さない・誤りの文も出さない", async ({
  page,
}) => {
  await mockApi(page, [mac()]);
  await usageApi(page, () => answer(win(null, null)));
  await open(page);
  await expect(pill(page)).toHaveText("使える");
  await expect(usage(page)).toBeVisible();
  expect(await usage(page).innerText()).not.toMatch(/\d+\s*%/);
  await expect(usage(page).locator("progress")).toHaveCount(0);
  await expect(usage(page).locator("[role=status]")).toHaveCount(0);
});

test("K1960-UI-003 枠が戻った後（percent 0・戻る時刻なし）は「いま 0%」・枠を超えた 120% は字は 120%・帯は 100 まで", async ({
  page,
}) => {
  await mockApi(page, [mac()]);
  let reply = answer(win(0, null));
  await usageApi(page, () => reply);
  await open(page);
  const five = box(page, "5 時間の枠");
  await expect(five.locator(".k-pc-usage-desc")).toHaveText("いま 0%", WAIT);
  await expect(five.locator("progress.k-pc-meter")).toHaveAttribute("value", "0");
  reply = answer(win(120, inMin(30)));
  await page.reload();
  await expect(five.locator(".k-pc-usage-desc")).toContainText("いま 120% ・", WAIT);
  await expect(five.locator("progress.k-pc-meter")).toHaveAttribute("value", "100");
});

test("K1960-UI-004 読めなかった（503・E-PAGE-003）：5 時間の枠の箱に正本の文を 1 行で出し、数も帯の長さも出さない。PC の一覧はそのまま", async ({
  page,
}) => {
  await mockApi(page, [mac()]);
  await usageApi(page, () => ({ status: 503, body: { error: "unavailable", code: "E-PAGE-003" } }));
  await open(page);
  await expect(pill(page)).toHaveText("使える");
  const note = box(page, "5 時間の枠").locator(".k-pc-usage-desc[role=status]");
  await expect(note).toHaveText(msg("E-PAGE-003"), WAIT);
  expect(await usage(page).innerText()).not.toMatch(/\d+\s*%/);
  await expect(usage(page).locator("progress")).toHaveCount(0);
});

test("K1960-UI-005 使った量の箱を出さない状態（PC がまだ使えない）では、使った量の口を呼ばない", async ({ page }) => {
  await mockApi(page, [mac(checking())]);
  const calls = await usageApi(page, () => answer(win(32, inMin(90))));
  await open(page);
  await expect(pill(page)).toHaveText("確かめています", WAIT);
  await expect(usage(page)).toHaveCount(0);
  expect(calls.n).toBe(0);
});
