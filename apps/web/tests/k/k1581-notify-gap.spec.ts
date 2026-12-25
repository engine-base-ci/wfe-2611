// v1.0.7 K-1581「自分の設定 › お知らせ：「静かにする時間」のカードが上の「出来事」のカードに付いている（間が 0）」の画面の試験（実 Chrome・実装より先に積む）。
//   正のモック：/dev/mock/f10 の me-notify・me-notify-failed（本番と同じ部品 features/F10/account/notify.tsx の Panel）。
//   間はトークン --k-s-md（本文の区画の間・タブの面の上の余白と同じ段）。生の px を決め打ちせず、:root の値を読んで比べる。
//   ログイン・外枠・役は本物。getMe は f10-ops-kit、知らせの口はこの試験の中で網の手前で差し替える。固定の待ちは使わない。
//   テストはチケットを作る人が書き、実装する人は変えない
import { expect, test, type Locator, type Page } from "@playwright/test";
import { signupViaApi } from "../_lib/api";
import { MOCK_BASE, WS_NAME, openAt } from "./f10-kit";
import { KYOTO_ID, SOLO_ID, WS_ID, mockOps, ok } from "./f10-ops-kit";

const PATH = "/notifications";
const SEC = 'section[aria-labelledby="notify-title"]';
// タブを替えた直後に閉じる途中の前の面も tabpanel として残る。いま見ている面だけを指す（k843-notify.spec.ts と同じ形）
const panel = (page: Page) => page.getByRole("tabpanel").and(page.locator(":not([inert])"));
const events = (page: Page) => panel(page).locator('section[aria-labelledby="nt-events"]');
const quiet = (page: Page) => panel(page).locator('section[aria-labelledby="nt-quiet"]');
const callout = (page: Page) => panel(page).locator(".k-callout");

const KEYS = [
  "approval_waiting",
  "mentioned",
  "handed_over",
  "clone_stopped",
  "clone_finished",
  "ticket_changed",
  "new_device",
] as const;
const settingsOf = (id: string) => ({
  workspace_id: id,
  email_digest: true,
  quiet_hours: { night: { start: "20:00", end: "08:00" }, off_days: ["sat", "sun"], holidays: false },
  paused_until: null,
  urgent_override: ["approval_due_today", "clone_stopped"],
  events: KEYS.map((key) => ({ key, bell: true, mail: true, fixed: key === "new_device" })),
});

/** :root の --k-s-md（px の数） */
const token = (page: Page) =>
  page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--k-s-md")));
/** 上の箱の下の端から下の箱の上の端まで（px） */
async function gapOf(upper: Locator, lower: Locator): Promise<number> {
  const a = await upper.boundingBox();
  const b = await lower.boundingBox();
  if (!a || !b) throw new Error("箱が見えない");
  return Math.round((b.y - (a.y + a.height)) * 10) / 10;
}

let owner: Awaited<ReturnType<typeof signupViaApi>>;
test.beforeAll(async () => {
  owner = await signupViaApi(WS_NAME);
});

async function start(page: Page, width: number, patch: "ok" | "fail" = "ok") {
  await mockOps(page);
  await page.route(/\/api\/v1\/me\/notification-settings/, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (req.method() !== "GET") {
      if (patch === "fail")
        return route.fulfill({
          status: 503,
          contentType: "application/json",
          body: JSON.stringify({ error: "down", code: "E-PAGE-003" }),
        });
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(ok(settingsOf(WS_ID)).body),
      });
    }
    const id = url.searchParams.get("workspace_id") ?? WS_ID;
    const known = [WS_ID, SOLO_ID, KYOTO_ID].includes(id) ? id : WS_ID;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(ok(settingsOf(known)).body),
    });
  });
  await openAt(page, owner.token, PATH, width);
  await expect(page.locator(SEC)).toBeVisible();
  await expect(page.locator(".k-page-loading-body")).toHaveCount(0);
  await expect(quiet(page)).toBeVisible();
}

for (const w of [375, 1440]) {
  test(`K1581-UI-001 幅 ${w}：本番 /notifications の「出来事」のカードの下の端と「静かにする時間」のカードの上の端の間は 0 より大きく、--k-s-md と同じ`, async ({
    page,
  }) => {
    await start(page, w);
    const gap = await gapOf(events(page), quiet(page));
    expect(gap).toBeGreaterThan(0);
    expect(gap).toBe(await token(page));
  });
}

test("K1581-UI-002 本番：保存に失敗した上の赤い箱（Callout）と「出来事」のカードの間も --k-s-md（箱どうしが付かない）", async ({
  page,
}) => {
  await start(page, 1440, "fail");
  const row = panel(page)
    .locator(".k-set-row")
    .filter({ has: page.locator(".k-set-name").filter({ hasText: /^\s*分身が実行を終えた\s*$/ }) });
  await row.getByLabel("メール", { exact: true }).click();
  await expect(callout(page)).toBeVisible();
  const gap = await gapOf(callout(page), events(page));
  expect(gap).toBeGreaterThan(0);
  expect(gap).toBe(await token(page));
  expect(await gapOf(events(page), quiet(page))).toBe(await token(page));
});

for (const id of ["me-notify", "me-notify-failed"]) {
  test(`K1581-UI-003 モック ${MOCK_BASE}/${id}：「出来事」と「静かにする時間」の間は --k-s-md（本番と同じ部品）${id === "me-notify-failed" ? "・上の赤い箱と「出来事」の間も同じ" : ""}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${MOCK_BASE}/${id}`);
    await expect(quiet(page)).toBeVisible();
    const t = await token(page);
    const gap = await gapOf(events(page), quiet(page));
    expect(gap).toBeGreaterThan(0);
    expect(gap).toBe(t);
    if (id === "me-notify-failed") expect(await gapOf(callout(page), events(page))).toBe(t);
  });
}
