// v1.0.7 K-1593「静かにする時間（夜と休みの日）を曜日・時刻・祝日で自由に選べるようにする」の画面の試験（実 Chrome・実装より先に積む）。
//   決定 D-192.11（D-154.60 の 4 つの型を改める・2026-12-24 本人が案 A を選んだ）。下絵 notify-night-holiday の案 A の状態 ①〜⑥ と、幅 320・375 の並び。
//   正のモック：/dev/mock/f10 の me-notify（① 既定）・me-notify-quiet（② 変えた後）。本番と同じ部品 features/F10/account/quiet-hours.tsx。
//   ログイン・外枠・役は本物。getMe は f10-ops-kit、知らせの口はこの試験の中で網の手前で差し替える。固定の待ちは使わない。
//   テストはチケットを作る人が書き、実装する人は変えない
import { expect, test, type Locator, type Page } from "@playwright/test";
import { signupViaApi } from "../_lib/api";
import { expectDisabled } from "../_lib/hydrated";
import { kOptions, kPick } from "../_lib/kselect";
import { MOCK_BASE, WS_NAME, openAt, overflowX } from "./f10-kit";
import { KYOTO_ID, SOLO_ID, WS_ID, mockOps, ok } from "./f10-ops-kit";

const PATH = "/notifications";
const SEC = 'section[aria-labelledby="notify-title"]';
const panel = (page: Page) => page.getByRole("tabpanel").and(page.locator(":not([inert])"));
const row = (page: Page) =>
  panel(page)
    .locator(".k-set-row")
    .filter({ has: page.locator(".k-set-name").filter({ hasText: /^\s*夜と休みの日\s*$/ }) });
const block = (page: Page) => row(page).getByRole("group", { name: "夜と休みの日を決める", exact: true });
const nightSwitch = (page: Page) => block(page).getByRole("switch", { name: "時刻で止める", exact: true });
const startSel = (page: Page) => block(page).getByRole("combobox", { name: "始まりの時刻", exact: true });
const endSel = (page: Page) => block(page).getByRole("combobox", { name: "終わりの時刻", exact: true });
const days = (page: Page) => block(page).getByRole("group", { name: "一日中止める曜日", exact: true });
const day = (page: Page, d: string) => days(page).getByRole("button", { name: d, exact: true });
const holiday = (page: Page) => block(page).getByLabel("祝日も", { exact: true });
const summary = (page: Page) => block(page).locator(".k-f10a-qsum");
const word = (page: Page, w: string) => block(page).locator(".k-f10a-qword", { hasText: new RegExp(`^${w}$`) });
const DAYS = ["月", "火", "水", "木", "金", "土", "日"];
const SAME = "始まりと終わりが同じ時刻です。違う時刻を選んでください";
const PENDING = "直すまで保存しません。今は前の設定のままです";
const ROW_FAIL = "保存できませんでした。もう一度、押してください";
const TOP_FAIL = "保存できませんでした。通信を確かめて、もう一度押してください";

type Quiet = { night: { start: string; end: string } | null; off_days: string[]; holidays: boolean };
const DEFAULT: Quiet = { night: { start: "20:00", end: "08:00" }, off_days: ["sat", "sun"], holidays: false };
const KEYS = [
  "approval_waiting",
  "mentioned",
  "handed_over",
  "clone_stopped",
  "clone_finished",
  "ticket_changed",
  "new_device",
] as const;
const settingsOf = (id: string, quiet: Quiet) => ({
  workspace_id: id,
  email_digest: true,
  quiet_hours: quiet,
  paused_until: null,
  urgent_override: ["approval_due_today", "clone_stopped"],
  events: KEYS.map((key) => ({ key, bell: true, mail: true, fixed: key === "new_device" })),
});

interface Net {
  patches: Record<string, unknown>[];
  /** 次の PATCH を 503 にする */
  failNext: () => void;
}
async function mockQuiet(page: Page, initial: Quiet = DEFAULT): Promise<Net> {
  const patches: Record<string, unknown>[] = [];
  let quiet = initial;
  let fail = false;
  await page.route(/\/api\/v1\/me\/notification-settings/, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (req.method() === "PATCH") {
      const body = (req.postDataJSON() as Record<string, unknown> | null) ?? {};
      patches.push(body);
      if (fail) {
        fail = false;
        return route.fulfill({
          status: 503,
          contentType: "application/json",
          body: JSON.stringify({ error: "unavailable", code: "E-PAGE-003", message: "", action: "" }),
        });
      }
      if (body["quiet_hours"]) quiet = body["quiet_hours"] as Quiet;
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(ok(settingsOf(WS_ID, quiet)).body),
      });
    }
    const id = url.searchParams.get("workspace_id") ?? WS_ID;
    const known = [WS_ID, SOLO_ID, KYOTO_ID].includes(id) ? id : WS_ID;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(ok(settingsOf(known, quiet)).body),
    });
  });
  return { patches, failNext: () => void (fail = true) };
}

let owner: Awaited<ReturnType<typeof signupViaApi>>;
test.beforeAll(async () => {
  owner = await signupViaApi(WS_NAME);
});

async function start(page: Page, o: { width?: number; quiet?: Quiet } = {}): Promise<Net> {
  await mockOps(page);
  const net = await mockQuiet(page, o.quiet);
  await openAt(page, owner.token, PATH, o.width ?? 1440);
  await expect(page.locator(SEC)).toBeVisible();
  await expect(page.locator(".k-page-loading-body")).toHaveCount(0);
  await expect(block(page)).toBeVisible();
  return net;
}

async function box(l: Locator) {
  const b = await l.boundingBox();
  if (!b) throw new Error("箱が見えない");
  return b;
}
const overlap = (a: { x: number; y: number; width: number; height: number }, b: typeof a) =>
  a.x < b.x + b.width - 0.5 && b.x < a.x + a.width - 0.5 && a.y < b.y + b.height - 0.5 && b.y < a.y + a.height - 0.5;

// ---------------------------------------------------------------- 状態 ①〜⑥
test("K1593-UI-001 ① 初めて開いた（既定）：▾ の 4 つのメニューは無い・時刻で止めるは「使う」・20:00 から・翌日 8:00 まで・土と日が入・祝日は外・まとめ「毎日 20:00〜翌 8:00 と、土・日 は一日中、メールを送りません」", async ({
  page,
}) => {
  await start(page);
  await expect(row(page).getByRole("button", { name: "静かにする時間を選ぶ" })).toHaveCount(0);
  await expect(page.getByText("平日 20:00〜8:00 ・ 土日")).toHaveCount(0);
  await expect(nightSwitch(page)).toHaveAttribute("aria-checked", "true");
  await expect(block(page)).toContainText("使う");
  await expect(startSel(page)).toContainText("20:00");
  await expect(endSel(page)).toContainText("8:00");
  await expect(word(page, "から")).toHaveCount(1);
  await expect(word(page, "翌日")).toHaveCount(1);
  await expect(word(page, "まで")).toHaveCount(1);
  await expect(days(page).getByRole("button")).toHaveText(DAYS);
  for (const d of DAYS)
    await expect(day(page, d)).toHaveAttribute("aria-pressed", d === "土" || d === "日" ? "true" : "false");
  await expect(holiday(page)).not.toBeChecked();
  await expect(summary(page)).toHaveText("毎日 20:00〜翌 8:00 と、土・日 は一日中、メールを送りません");
  await expect(summary(page)).toHaveAttribute("data-tone", "on");
});

test("K1593-UI-002 時刻の選び：始まり・終わりとも 0:00〜23:30 の 30 分きざみ 48 個（頭の 0 は落とす）", async ({
  page,
}) => {
  await start(page);
  const want = Array.from({ length: 48 }, (_, i) => `${Math.floor(i / 2)}:${i % 2 ? "30" : "00"}`);
  expect(await kOptions(page, startSel(page))).toEqual(want);
  expect(await kOptions(page, endSel(page))).toEqual(want);
});

test("K1593-UI-003 ② 変えた後：始まり 22:00・終わり 7:00・土を外す・祝日もを入れる → 押すたびに 1 回ずつ保存（体は quiet_hours の 3 つの鍵だけ）・最後の体は night 22:00〜07:00・off_days sun・holidays 真・まとめ「毎日 22:00〜翌 7:00 と、日・祝日 は一日中、メールを送りません」・開き直しても同じ", async ({
  page,
}) => {
  const net = await start(page);
  await kPick(page, startSel(page), "22:00");
  await expect.poll(() => net.patches.length).toBe(1);
  await kPick(page, endSel(page), "7:00");
  await expect.poll(() => net.patches.length).toBe(2);
  await day(page, "土").click();
  await expect.poll(() => net.patches.length).toBe(3);
  await holiday(page).check();
  await expect.poll(() => net.patches.length).toBe(4);
  for (const b of net.patches) {
    expect(Object.keys(b).sort()).toEqual(["quiet_hours", "workspace_id"]);
    expect(Object.keys(b["quiet_hours"] as object).sort()).toEqual(["holidays", "night", "off_days"]);
  }
  expect(net.patches.at(-1)).toEqual({
    workspace_id: WS_ID,
    quiet_hours: { night: { start: "22:00", end: "07:00" }, off_days: ["sun"], holidays: true },
  });
  await expect(summary(page)).toHaveText("毎日 22:00〜翌 7:00 と、日・祝日 は一日中、メールを送りません");
  await page.reload();
  await expect(block(page)).toBeVisible();
  await expect(startSel(page)).toContainText("22:00");
  await expect(endSel(page)).toContainText("7:00");
  await expect(day(page, "土")).toHaveAttribute("aria-pressed", "false");
  await expect(day(page, "日")).toHaveAttribute("aria-pressed", "true");
  await expect(holiday(page)).toBeChecked();
});

test("K1593-UI-004 終わりが始まりより後（9:00〜18:00）は「翌日」を出さず、まとめも「毎日 9:00〜18:00 と、…」・送る体は night 09:00〜18:00", async ({
  page,
}) => {
  const net = await start(page);
  await kPick(page, startSel(page), "9:00");
  await kPick(page, endSel(page), "18:00");
  await expect(word(page, "翌日")).toHaveCount(0);
  await expect(summary(page)).toHaveText("毎日 9:00〜18:00 と、土・日 は一日中、メールを送りません");
  await expect
    .poll(() => (net.patches.at(-1)?.["quiet_hours"] as Quiet | undefined)?.night)
    .toEqual({ start: "09:00", end: "18:00" });
});

test("K1593-UI-005 ③ 誤り：始まりと終わりを同じ時刻（8:00〜8:00）にすると誤りの行「始まりと終わりが同じ時刻です…」・2 つの欄は赤い縁（data-invalid）で誤りの行を説明（aria-describedby）に持つ・まとめは「直すまで保存しません…」・送らない。違う時刻に直すと誤りが消えて 1 回送る", async ({
  page,
}) => {
  const net = await start(page);
  await kPick(page, startSel(page), "8:00");
  await expect(block(page).getByRole("alert")).toHaveText(SAME);
  await expect(summary(page)).toHaveText(PENDING);
  await expect(row(page).locator(".k-field[data-invalid]")).toHaveCount(2);
  // 読み上げ：2 つの欄は誤りの行を説明（aria-describedby）に持つ。知らせるのは誤りの行（alert）だけで、まとめは誤りの間は読み上げない
  const errId = await block(page).getByRole("alert").getAttribute("id");
  expect(errId).toBeTruthy();
  for (const sel of [startSel(page), endSel(page)]) {
    expect(((await sel.getAttribute("aria-describedby")) ?? "").split(" ")).toContain(errId);
    await expect(sel).toHaveAccessibleDescription(SAME);
  }
  await expect(summary(page)).toHaveAttribute("aria-live", "off");
  await expect(word(page, "翌日")).toHaveCount(0);
  expect(net.patches).toEqual([]);
  await kPick(page, endSel(page), "17:30");
  await expect(block(page).getByRole("alert")).toHaveCount(0);
  await expect(row(page).locator(".k-field[data-invalid]")).toHaveCount(0);
  for (const sel of [startSel(page), endSel(page)]) await expect(sel).not.toHaveAttribute("aria-describedby", /.+/);
  await expect(summary(page)).toHaveAttribute("aria-live", "polite");
  await expect.poll(() => net.patches.length).toBe(1);
  expect(net.patches[0]).toEqual({
    workspace_id: WS_ID,
    quiet_hours: { night: { start: "08:00", end: "17:30" }, off_days: ["sat", "sun"], holidays: false },
  });
});

test("K1593-UI-006 ④ 時刻を使わない・休みの日だけ：時刻で止めるを切ると「使わない」・2 つの欄は押せない・体は night null・まとめ「土・日 は一日中、メールを送りません」。入れ直すと前の時刻で戻る", async ({
  page,
}) => {
  const net = await start(page);
  await nightSwitch(page).click();
  await expect(nightSwitch(page)).toHaveAttribute("aria-checked", "false");
  await expect(block(page)).toContainText("使わない");
  await expectDisabled(startSel(page));
  await expectDisabled(endSel(page));
  await expect(summary(page)).toHaveText("土・日 は一日中、メールを送りません");
  await expect.poll(() => net.patches.length).toBe(1);
  expect(net.patches[0]).toEqual({
    workspace_id: WS_ID,
    quiet_hours: { night: null, off_days: ["sat", "sun"], holidays: false },
  });
  await nightSwitch(page).click();
  await expect(startSel(page)).toBeEnabled();
  await expect(startSel(page)).toContainText("20:00");
  await expect(endSel(page)).toContainText("8:00");
});

test("K1593-UI-007 ⑤ 何も選んでいない（前の「使わない」を読んだ）：時刻は使わない・札は全部外・祝日も外・まとめは「いつでもメールを送ります（静かにする時間を使わない）」で data-tone off", async ({
  page,
}) => {
  await start(page, { quiet: { night: null, off_days: [], holidays: false } });
  await expect(nightSwitch(page)).toHaveAttribute("aria-checked", "false");
  for (const d of DAYS) await expect(day(page, d)).toHaveAttribute("aria-pressed", "false");
  await expect(holiday(page)).not.toBeChecked();
  await expect(summary(page)).toHaveText("いつでもメールを送ります（静かにする時間を使わない）");
  await expect(summary(page)).toHaveAttribute("data-tone", "off");
});

test("K1593-UI-008 ⑥ 注意：7 日とも選ぶと最後に送る体は off_days 7 つ・まとめは「毎日一日中、メールを送りません。届くのは受け箱だけになります」で data-tone warn・月〜金だけなら「平日」と書く", async ({
  page,
}) => {
  const net = await start(page);
  for (const d of ["月", "火", "水", "木", "金"]) await day(page, d).click();
  await expect(summary(page)).toHaveText("毎日一日中、メールを送りません。届くのは受け箱だけになります");
  await expect(summary(page)).toHaveAttribute("data-tone", "warn");
  // 送っている間に押した値は答えの後に最後の 1 つだけ送る：最後に送った体が 7 日とも
  await expect
    .poll(() => (net.patches.at(-1)?.["quiet_hours"] as Quiet | undefined)?.off_days)
    .toEqual(["mon", "tue", "wed", "thu", "fri", "sat", "sun"]);
  await day(page, "土").click();
  await day(page, "日").click();
  await expect(summary(page)).toHaveText("毎日 20:00〜翌 8:00 と、平日 は一日中、メールを送りません");
});

test("K1593-UI-009 ⑥ 保存できなかった（503）：押した値は前に戻り、行の補足が「保存できませんでした。もう一度、押してください」・上の赤い箱・次に押して保存できると両方消える", async ({
  page,
}) => {
  const net = await start(page);
  net.failNext();
  await day(page, "水").click();
  await expect(row(page)).toContainText(ROW_FAIL);
  await expect(page.getByText(TOP_FAIL, { exact: true })).toBeVisible();
  await expect(day(page, "水")).toHaveAttribute("aria-pressed", "false");
  await day(page, "水").click();
  await expect(day(page, "水")).toHaveAttribute("aria-pressed", "true");
  await expect(row(page)).not.toContainText(ROW_FAIL);
  await expect(page.getByText(TOP_FAIL, { exact: true })).toHaveCount(0);
  await expect.poll(() => net.patches.length).toBe(2);
});

// ---------------------------------------------------------------- 並び（iPhone の幅・PC）
for (const width of [320, 375, 430, 1440]) {
  test(`K1593-UI-010 幅 ${width}：時刻の欄は「から」「翌日」「まで」の字に重ならない・欄の ▾ は欄の右の端の中・欄の幅は 2 つ同じ（縮まない）・曜日の札 7 つは 1 列（同じ高さ・重ならない・欄の箱の中）・「祝日も」は札の列より下・横にはみ出さない`, async ({
    page,
  }) => {
    await start(page, { width });
    const s = await box(startSel(page));
    const e = await box(endSel(page));
    expect(Math.abs(s.width - e.width)).toBeLessThan(1);
    for (const w of ["から", "翌日", "まで"]) {
      const b = await box(word(page, w));
      expect(overlap(s, b), `始まりの欄と「${w}」`).toBe(false);
      expect(overlap(e, b), `終わりの欄と「${w}」`).toBe(false);
    }
    expect(overlap(s, e)).toBe(false);
    for (const sel of [startSel(page), endSel(page)]) {
      const f = await box(sel);
      const caret = await box(sel.locator(".k-kselect-caret"));
      expect(caret.x + caret.width).toBeLessThanOrEqual(f.x + f.width + 0.5);
      expect(caret.x).toBeGreaterThan(f.x + f.width / 2);
      // 時刻の字と ▾ が重ならない
      const text = await box(sel.locator(".k-kselect-faces, .k-kselect-placeholder").first());
      expect(overlap(text, caret), "時刻の字と ▾").toBe(false);
    }
    const chips = await days(page).getByRole("button").all();
    expect(chips).toHaveLength(7);
    const bs = await Promise.all(chips.map(box));
    for (const b of bs) expect(Math.abs(b.y - bs[0]!.y), "札は 1 列").toBeLessThan(1);
    for (let i = 1; i < bs.length; i++) expect(bs[i]!.x).toBeGreaterThanOrEqual(bs[i - 1]!.x + bs[i - 1]!.width - 0.5);
    for (const b of bs) expect(b.height).toBeGreaterThanOrEqual(24);
    const blk = await box(block(page));
    expect(bs[6]!.x + bs[6]!.width).toBeLessThanOrEqual(blk.x + blk.width + 0.5);
    const hol = await box(holiday(page).locator("xpath=ancestor::label[1]"));
    expect(hol.y).toBeGreaterThanOrEqual(bs[0]!.y + bs[0]!.height - 0.5);
    expect(await overflowX(page), "横の溢れ（scrollWidth − clientWidth）").toBeLessThanOrEqual(0);
  });
}

test("K1593-UI-011 幅 320：始まりの欄の「から」と終わりの欄（翌日・まで）が折り返しても、どの字も欄に重ならず、時刻の字は欄の中で切れない", async ({
  page,
}) => {
  await start(page, { width: 320 });
  await kPick(page, startSel(page), "23:30");
  await kPick(page, endSel(page), "11:30");
  const s = await box(startSel(page));
  const e = await box(endSel(page));
  for (const w of ["から", "翌日", "まで"]) {
    const b = await box(word(page, w));
    expect(overlap(s, b)).toBe(false);
    expect(overlap(e, b)).toBe(false);
  }
  for (const sel of [startSel(page), endSel(page)]) {
    const faces = sel.locator(".k-kselect-faces").first();
    const clipped = await faces.evaluate((el) => el.scrollWidth > el.clientWidth + 0.5);
    expect(clipped, "時刻の字が切れていない").toBe(false);
  }
});

// ---------------------------------------------------------------- 正のモック
test("K1593-MK-001 モック me-notify（① 既定）と me-notify-quiet（② 変えた後・いま止めている）：夜と休みの日の欄が本番と同じ部品で描かれ、まとめの字が状態どおり・▾ の 4 つのメニューは無い", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${MOCK_BASE}/me-notify`);
  await expect(block(page)).toBeVisible();
  await expect(summary(page)).toHaveText("毎日 20:00〜翌 8:00 と、土・日 は一日中、メールを送りません");
  await expect(page.getByRole("button", { name: "静かにする時間を選ぶ" })).toHaveCount(0);
  await page.goto(`${MOCK_BASE}/me-notify-quiet`);
  await expect(block(page)).toBeVisible();
  await expect(summary(page)).toHaveText("毎日 22:00〜翌 7:00 と、日・祝日 は一日中、メールを送りません");
  await expect(page.getByText("いま止めています ・ 今日いっぱい")).toBeVisible();
  await expect(holiday(page)).toBeChecked();
});

test("K1593-MK-002 モック me-notify：押すとその場で値が替わる（土を外すとまとめが「…と、日 は一日中…」・同じ時刻で誤りの行）", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(`${MOCK_BASE}/me-notify`);
  await expect(block(page)).toBeVisible();
  await day(page, "土").click();
  await expect(summary(page)).toHaveText("毎日 20:00〜翌 8:00 と、日 は一日中、メールを送りません");
  await kPick(page, startSel(page), "8:00");
  await expect(block(page).getByRole("alert")).toHaveText(SAME);
});
