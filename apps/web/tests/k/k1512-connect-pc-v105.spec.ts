// K-1512「自分の PC をつなぐの画面（v1.0.5）」の画面の試験（実 Chrome・K1512-UI-001〜029・実装より先に積む）。
//   画面：/setup/bridge（features/F3/connect-pc）。正のモック：/dev/mock/f3-pc の v105-* の 26 状態（mocks-v105.tsx・parts-v105.tsx。v105-env-dev は人の確かめ K1512-HC-001）。
//   決め：D-191.1（1 往復の後だけ「使える」）・D-191.2（もう入っている PC は版でそろえる）・D-191.3（開発用と本番の口を分ける）・D-191.4／D-191.22（Mac は Universal 1 本・署名なし）。
//   Kaname の口（/api/v1/…）とこの PC の口（127.0.0.1:38617）は網の手前（page.route）で差し替える。本人の Bridge には届かせない。開発用の口 38618 は呼ばれたら数える（本番の画面は呼ばない）。
//   固定の待ち（waitForTimeout）は使わない：口の答えは約束で止めて放し、一覧の次の読みは画面の変わりを expect で待つ（一覧は 5 秒ごと・15 秒まで）。
//   テストはチケットを切る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Page } from "@playwright/test";
import { MATCH_WIDTHS, matchMock, type MatchOptions } from "./stage2-match";
import {
  BODY,
  MINI,
  D1,
  CODE,
  WAIT,
  MAC_UA,
  WIN_UA,
  LINUX_UA,
  IPHONE_UA,
  BRIDGE_WIN_UA,
  TAKEN_MAC,
  TAKEN_WIN,
  APP_CHECKING,
  LOST_BODY,
  msg,
  LOGIN_NG,
  checking,
  failed,
  lost,
  mac,
  mini,
  gate,
  ping,
  release,
  setUa,
  remember,
  mockApi,
  open,
  dialog,
  step,
  row,
  pill,
  card,
  steps,
  stateOf,
  again,
  overflowX,
  wakeFrames,
  UPDATING,
  type Dev,
  type Res,
} from "./k1512-connect-pc-kit";
import {
  pairs,
  DRIVE,
} from "./k1512-connect-pc-drive";

// ---------------------------------------------------------------- 小窓（はじめて）

test("K1512-UI-002 はじめて・Mac：受け取るボタン 1 つ（Universal・arch なし）→ ✓・受け取りの知らせ・Mac の越え方を開いた形", async ({
  page,
}) => {
  await setUa(page, MAC_UA);
  const m = await mockApi(page);
  await open(page);
  await expect(dialog(page)).toBeVisible();
  const s1 = step(page, 0);
  await expect(s1.locator("[data-take]")).toHaveCount(1);
  await expect(s1.locator('[data-take="mac"]')).toHaveText("Mac 用を受け取る");
  await expect(s1).toContainText("Apple シリコンと Intel のどちらの Mac でも動きます");
  await s1.locator('[data-take="mac"]').click();
  await expect.poll(() => m.downloads).toEqual([{ os: "mac", search: "" }]);
  await expect(s1.locator(".k-step-dot")).toHaveText("✓");
  await expect(s1.getByRole("status").filter({ hasText: TAKEN_MAC })).toBeVisible();
  const w = s1.locator("[data-os-warning]");
  await expect(w).toHaveCount(1);
  expect(await w.evaluate((d) => (d as HTMLDetailsElement).open), "開いた形").toBe(true);
  await expect(w.locator('[data-os-warning-os="mac"]')).toHaveCount(1);
  await expect(w.locator('[data-os-warning-os="win"]')).toHaveCount(0);
  await expect(s1.locator("[data-take]")).toHaveCount(0);
});

test("K1512-UI-003 はじめて・Windows：受け取るボタン 1 つ → ✓・受け取りの知らせ・Windows の越え方（開いた形・2 つの警告）", async ({
  page,
}) => {
  await setUa(page, WIN_UA);
  const m = await mockApi(page);
  await open(page);
  const s1 = step(page, 0);
  await expect(s1.locator("[data-take]")).toHaveCount(1);
  await expect(s1.locator('[data-take="win"]')).toHaveText("Windows 用を受け取る");
  await expect(s1).toContainText("Windows 10・11（64 ビット）用を選びました");
  await s1.locator('[data-take="win"]').click();
  await expect.poll(() => m.downloads.map((d) => d.os)).toEqual(["win"]);
  await expect(s1.locator(".k-step-dot")).toHaveText("✓");
  await expect(s1.getByRole("status").filter({ hasText: TAKEN_WIN })).toBeVisible();
  const w = s1.locator("[data-os-warning]");
  expect(await w.evaluate((d) => (d as HTMLDetailsElement).open)).toBe(true);
  await expect(w.locator("summary")).toHaveText("「一般的にダウンロードされていません」「PC が保護されました」と出たとき");
  await expect(w).toContainText("「詳細情報」を押す");
  await expect(w).toContainText("「実行」を押す");
});

test("K1512-UI-004 PC の種類が分からない（Linux）・Mac で「ほかの PC 用」：Mac 用と Windows 用の 2 つと理由の 1 行", async ({
  page,
}) => {
  await setUa(page, LINUX_UA);
  await mockApi(page);
  await open(page);
  const s1 = step(page, 0);
  const two = async () => {
    await expect(s1.getByRole("button", { name: "Mac 用を受け取る" })).toHaveText("Mac 用");
    await expect(s1.getByRole("button", { name: "Windows 用を受け取る" })).toHaveText("Windows 用");
    await expect(s1).toContainText("この PC の種類が分からないので、使う PC に合う方を選んでください");
  };
  await two();

  const p2 = await page.context().newPage();
  await setUa(p2, MAC_UA);
  await mockApi(p2);
  await open(p2);
  const s2 = step(p2, 0);
  await expect(s2.locator("[data-take]")).toHaveCount(1);
  await s2.getByRole("button", { name: "ほかの PC 用" }).click();
  await expect(s2.getByRole("button", { name: "Mac 用を受け取る" })).toHaveText("Mac 用");
  await expect(s2.getByRole("button", { name: "Windows 用を受け取る" })).toHaveText("Windows 用");
  await p2.close();
});

test("K1512-UI-005 受け取れない（404 E-CONN-014）→ もう一度押して受け取れた：1 段目の中の失敗の文・丸は 1 のまま・2 回目で消える", async ({
  page,
}) => {
  await setUa(page, MAC_UA);
  const m = await mockApi(page);
  m.download = { status: 404, code: "E-CONN-014" };
  await open(page);
  const s1 = step(page, 0);
  await s1.locator('[data-take="mac"]').click();
  await expect(s1.getByRole("alert")).toHaveText(msg("E-CONN-014"));
  await expect(s1.locator(".k-step-dot")).toHaveText("1");
  await expect(s1.locator('[data-take="mac"]')).toBeEnabled();
  m.download = null;
  await s1.locator('[data-take="mac"]').click();
  await expect(s1.getByRole("status").filter({ hasText: TAKEN_MAC })).toBeVisible();
  await expect(s1.getByRole("alert")).toHaveCount(0);
  expect(m.downloads.map((d) => d.os)).toEqual(["mac", "mac"]);
});

test("K1512-UI-006 受け取りの口が 401：入り直しへ（/login?next=%2Fsetup%2Fbridge）", async ({ page }) => {
  await setUa(page, MAC_UA);
  const m = await mockApi(page);
  m.download = { status: 401, code: "UNAUTHENTICATED" };
  await open(page);
  await step(page, 0).locator('[data-take="mac"]').click();
  await expect(page).toHaveURL(/\/login\?next=%2Fsetup%2Fbridge$/);
});

test("K1512-UI-007 アプリがコードを受け取った → 1 往復を確かめている → 使える：小窓の 2 段目 ✓・3 段目の進み・使えるで小窓が閉じる", async ({
  page,
}) => {
  await setUa(page, MAC_UA);
  const m = await mockApi(page);
  await open(page);
  await expect(dialog(page)).toBeVisible();
  m.devices = [mac({ ...checking(), verified_at: null })];
  await expect(step(page, 1).getByRole("status").filter({ hasText: "アプリがコードを受け取りました" })).toBeVisible(WAIT);
  await expect(step(page, 1).locator(".k-step-dot")).toHaveText("✓");
  await expect(step(page, 2).locator(".k-step-title")).toHaveText("確かめる（1 往復）");
  const ol = steps(step(page, 2));
  await expect(ol.locator("li")).toHaveCount(3);
  expect(await stateOf(ol)).toEqual(["done", "now", "todo"]);
  m.devices = [mac()];
  await expect(dialog(page)).toHaveCount(0, WAIT);
  await expect(pill(page)).toHaveText("使える");
  await expect(row(page).locator(".k-pc-detail")).toHaveText("12/06 14:02 に確かめた ・ Bridge v1.0.5");
});

test("K1512-UI-008 小窓の確かめが通らない（E-CONN-021・ログインしていない）→ もう一度確かめる：進みの「!」・直し方・確かめ直すの口 1 回・次の読みで確かめ中", async ({
  page,
}) => {
  await setUa(page, MAC_UA);
  const m = await mockApi(page);
  await open(page);
  await expect(dialog(page)).toBeVisible();
  m.devices = [mac({ ...failed(), health: [LOGIN_NG] })];
  const s3 = step(page, 2);
  await expect(steps(s3)).toBeVisible(WAIT);
  expect(await stateOf(steps(s3))).toEqual(["done", "fail", "todo"]);
  await expect(s3.locator('[data-part="claude-fix"]')).toHaveCount(1);
  await again(s3).click();
  await expect.poll(() => m.probes).toEqual([{ id: D1, body: {} }]);
  m.devices = [mac({ ...checking(), verified_at: null })];
  await expect.poll(() => stateOf(steps(s3)), WAIT).toEqual(["done", "now", "todo"]);
});

// ---------------------------------------------------------------- 行の確かめ直す

test("K1512-UI-009 行の「もう一度確かめる」の失敗：409 E-CONN-018・409 E-CONN-019・404・429 の文。どの後も押せる", async ({
  page,
}) => {
  const m = await mockApi(page, [mac({ ...failed(), health: [] })]);
  await open(page);
  const r = row(page);
  const cases: [Res, string | RegExp][] = [
    [{ status: 409, body: { error: "conflict", code: "E-CONN-018" } }, msg("E-CONN-018")],
    [{ status: 409, body: { error: "conflict", code: "E-CONN-019" } }, msg("E-CONN-019")],
    [{ status: 404, body: { error: "not_found", code: "NOT_FOUND" } }, msg("E-PAGE-007")],
    [{ status: 429, body: { error: "rate_limited", code: "RATE_LIMITED", retry_after_sec: 30 } }, /30秒/],
  ];
  for (const [i, [res, text]] of cases.entries()) {
    m.probe = res;
    await again(r).click();
    await expect.poll(() => m.probes.length).toBe(i + 1);
    await expect(r.getByRole("alert").filter({ hasText: text })).toBeVisible();
    await expect(again(r)).toBeEnabled();
  }
});

test("K1512-UI-010 確かめ直すの答えを待つ間に 2 回押す：押せない・口は 1 回・放すとまた押せる", async ({ page }) => {
  const m = await mockApi(page, [mac({ ...failed(), health: [] })]);
  m.probeHold = gate();
  await open(page);
  const b = again(row(page));
  await b.click();
  await expect.poll(() => m.probes.length).toBe(1);
  await expect
    .poll(() => b.evaluate((e) => (e as HTMLButtonElement).disabled || e.getAttribute("aria-busy") === "true"))
    .toBe(true);
  await b.click({ force: true }).catch(() => undefined);
  m.probeHold.open();
  await expect(b).toBeEnabled();
  expect(m.probes.length).toBe(1);
});

// ---------------------------------------------------------------- この PC の Bridge

test("K1512-UI-011 この PC の Bridge が同じ版：比べの口に ?version=1.0.5・ボタン 1 つでつなぐ。比べの口が 503 なら前の文", async ({
  page,
}) => {
  const m = await mockApi(page);
  m.local.ping = ping();
  m.latest = release("same");
  await open(page);
  await expect(card(page)).toHaveAttribute("data-this-pc", "same");
  await expect(card(page)).toContainText("この PC に Bridge v1.0.5 が入っています（最新）。コードを打たずに、ボタン 1 つでつなげます。");
  expect(m.latestQueries).toEqual(["?version=1.0.5"]);
  await card(page).getByRole("button", { name: "この PC の Bridge につなぐ" }).click();
  await expect.poll(() => m.local.pairs).toEqual([{ code: CODE }]);
  expect(m.codes).toBe(1);
  await expect(dialog(page)).toHaveCount(0);

  const p2 = await page.context().newPage();
  const m2 = await mockApi(p2);
  m2.local.ping = ping();
  m2.latest = { status: 503, body: { error: "connectivity", code: "E-PAGE-007" } };
  await open(p2);
  await expect(card(p2)).toContainText("この PC に Bridge が入っています（v1.0.5）。コードを打たずに、ボタン 1 つでつなげます。");
  await expect(card(p2).getByRole("button", { name: "この PC の Bridge につなぐ" })).toBeEnabled();
  await p2.close();
});


test("K1512-UI-012 古い版 → 最新に置き換えてつなぐ → 進み → Bridge が止まる間も置き換え中 → つながる → 使える。つないでいる PC の古い版にもカード", async ({
  page,
}) => {
  const m = await mockApi(page);
  m.local.ping = ping({ version: "0.9.4" });
  m.latest = release("old");
  m.local.progress = UPDATING("now", "todo");
  await open(page);
  await expect(card(page)).toHaveAttribute("data-this-pc", "old");
  await expect(card(page)).toContainText("この PC の Bridge は v0.9.4 で、最新は v1.0.5 です。最新に置き換えてからつなぎます。");
  await card(page).getByRole("button", { name: "最新に置き換えてつなぐ" }).click();
  await expect.poll(() => m.local.updates).toEqual([{ code: CODE }]);
  expect(m.codes).toBe(1);
  await expect(card(page)).toHaveAttribute("data-this-pc", "updating");
  const ol = steps(card(page), "置き換えの進み");
  await expect.poll(() => stateOf(ol)).toEqual(["now", "todo", "todo", "todo"]);
  // 2 段目で Bridge が止まる：/ping も進みも届かない。一覧と /ping の読みが 2 回過ぎてもカードは置き換え中・進みは前のまま
  m.local.ping = null;
  const r0 = m.reads;
  await expect.poll(() => m.reads, WAIT).toBeGreaterThanOrEqual(r0 + 2);
  await expect(card(page)).toHaveAttribute("data-this-pc", "updating");
  expect(await stateOf(ol)).toEqual(["now", "todo", "todo", "todo"]);
  // 開き直した Bridge（v1.0.5）の /ping が戻ると続く
  m.latest = release("same");
  m.local.progress = UPDATING("done", "done");
  m.local.ping = ping({ version: "1.0.5", connected: false });
  await expect.poll(() => stateOf(ol), WAIT).toEqual(["done", "done", "now", "todo"]);
  // つながった：本物の Bridge は /ping が connected: true を返し、一覧の行は checking（それでもカードは置き換え中のまま）
  m.devices = [mac({ ...checking(), verified_at: null })];
  m.local.ping = ping({ version: "1.0.5", connected: true, device_id: D1 });
  await expect.poll(() => stateOf(ol), WAIT).toEqual(["done", "done", "done", "now"]);
  await expect(card(page)).toHaveAttribute("data-this-pc", "updating");
  m.devices = [mac()];
  await expect(card(page)).toHaveCount(0, WAIT);
  await expect(pill(page)).toHaveText("使える");

  // つないでいる PC の古い Bridge：カード old が出て、押すとコードを作らず POST /update を本文なしで呼ぶ
  const p2 = await page.context().newPage();
  const m2 = await mockApi(p2, [mac({ version: "0.9.4" })]);
  m2.local.ping = ping({ version: "0.9.4", connected: true, device_id: D1 });
  m2.latest = release("old");
  await open(p2);
  await expect(card(p2)).toHaveAttribute("data-this-pc", "old", WAIT);
  await card(p2).getByRole("button", { name: "最新に置き換えてつなぐ" }).click();
  await expect.poll(() => m2.local.updates).toEqual([{}]);
  expect(m2.codes).toBe(0);
  await p2.close();
});

test("K1512-UI-013 置き換えの失敗：失敗の文・「もう一度置き換える」で POST /update の 2 回目・「Mac 用を受け取る（手で入れ直す）」で受け取りの口", async ({
  page,
}) => {
  await setUa(page, MAC_UA);
  const m = await mockApi(page);
  m.local.ping = ping({ version: "0.9.4" });
  m.latest = release("old");
  m.local.progress = {
    running: false,
    version: "1.0.5",
    steps: [
      { text: "最新（v1.0.5）を受け取る", state: "failed" },
      { text: "置き換えて開き直す", state: "todo" },
    ],
    message: "受け取りが途中で切れました。もう一度押すか、手で入れ直してください",
  };
  await open(page);
  await card(page).getByRole("button", { name: "最新に置き換えてつなぐ" }).click();
  await expect(card(page)).toHaveAttribute("data-this-pc", "update-failed", WAIT);
  await expect(card(page).getByRole("alert")).toHaveText(
    "置き換えられませんでした。受け取りが途中で切れました。もう一度押すか、手で入れ直してください",
  );
  await card(page).getByRole("button", { name: "もう一度置き換える" }).click();
  await expect.poll(() => m.local.updates.length).toBe(2);
  await card(page).getByRole("button", { name: "Mac 用を受け取る（手で入れ直す）" }).click();
  await expect.poll(() => m.downloads.map((d) => d.os)).toEqual(["mac"]);

  // 端末が分からない（Linux の UA）：mac に倒す（受け取るボタンは 1 つ）
  const p2 = await page.context().newPage();
  await setUa(p2, LINUX_UA);
  const m2 = await mockApi(p2);
  m2.local.ping = ping({ version: "0.9.4" });
  m2.latest = release("old");
  m2.local.progress = m.local.progress;
  await open(p2);
  await card(p2).getByRole("button", { name: "最新に置き換えてつなぐ" }).click();
  await expect(card(p2)).toHaveAttribute("data-this-pc", "update-failed", WAIT);
  await expect(card(p2).getByRole("button", { name: /用を受け取る（手で入れ直す）$/ })).toHaveCount(1);
  await card(p2).getByRole("button", { name: "Mac 用を受け取る（手で入れ直す）" }).click();
  await expect.poll(() => m2.downloads.map((d) => d.os)).toEqual(["mac"]);
  await p2.close();
});

test("K1512-UI-014 POST /update の答え：404（古い Bridge）・409 other_account・409 blocked・502・200 latest。コードの口が 503 なら POST /update に進まない", async ({
  page,
}) => {
  const cases: [Res, string, string | null][] = [
    [{ status: 404, body: { error: "not_found" } }, "update-failed", "この PC の Bridge は古いので、画面から置き換えられません。手で入れ直してください"],
    [{ status: 409, body: { reason: "other_account", message: "別のアカウントです" } }, "other-account", null],
    [{ status: 409, body: { reason: "blocked", message: "新しい版（1.0.5）があります。開発中の起動なので入れ替えません" } }, "update-failed", "新しい版（1.0.5）があります。開発中の起動なので入れ替えません"],
    [{ status: 502, body: { reason: "unreachable", message: "Kaname に届かないので、最新の版を確かめられません。ネットワークを確かめてからもう一度押してください" } }, "update-failed", "Kaname に届かないので、最新の版を確かめられません。ネットワークを確かめてからもう一度押してください"],
    // Bridge が「もう最新」と答えた：比べを same として扱う（比べの口は読み直さない）
    [{ status: 200, body: { state: "latest" } }, "same", null],
  ];
  for (const [res, kind, text] of cases) {
    const p = await page.context().newPage();
    const m = await mockApi(p);
    m.local.ping = ping({ version: "0.9.4" });
    m.latest = release("old");
    m.local.update = () => res;
    await open(p);
    await card(p).getByRole("button", { name: "最新に置き換えてつなぐ" }).click();
    await expect(card(p)).toHaveAttribute("data-this-pc", kind);
    if (text) await expect(card(p).getByRole("alert")).toContainText(text);
    expect(m.latestQueries).toEqual(["?version=0.9.4"]);
    await p.close();
  }

  // コードの口が 503：POST /update は 0 回・今の problem の知らせ・カードは old のまま押し直せる
  const p = await page.context().newPage();
  const m = await mockApi(p);
  m.local.ping = ping({ version: "0.9.4" });
  m.latest = release("old");
  m.codeStatus = 503;
  await open(p);
  const btn = card(p).getByRole("button", { name: "最新に置き換えてつなぐ" });
  await btn.click();
  await expect.poll(() => m.codes).toBe(1);
  await expect(p.locator(BODY)).toContainText(msg("E-PAGE-007"));
  expect(m.local.updates).toEqual([]);
  await expect(card(p)).toHaveAttribute("data-this-pc", "old");
  await expect(btn).toBeEnabled();
  m.codeStatus = 201;
  await btn.click();
  await expect.poll(() => m.local.updates).toEqual([{ code: CODE }]);
  await p.close();
});

test("K1512-UI-015 壊れた Bridge：版が空（Mac）・比べ broken（Windows）で入れ直しの手順 4 つと受け取るボタン", async ({
  page,
}) => {
  await setUa(page, MAC_UA);
  const m = await mockApi(page);
  m.local.ping = ping({ version: "" });
  await open(page);
  await expect(card(page)).toHaveAttribute("data-this-pc", "broken");
  const how = card(page).locator('ol[aria-label="入れ直しの手順"] li');
  await expect(how).toHaveCount(4);
  await expect(how.first()).toHaveText("画面上のメニューバーの Kaname の印 →「終了」で Bridge を止める");
  await card(page).getByRole("button", { name: "Mac 用を受け取る" }).click();
  await expect.poll(() => m.downloads.map((d) => d.os)).toEqual(["mac"]);

  const p2 = await page.context().newPage();
  await setUa(p2, WIN_UA);
  const m2 = await mockApi(p2);
  m2.local.ping = ping({ version: "abc" });
  m2.latest = release("broken");
  await open(p2);
  await expect(card(p2)).toHaveAttribute("data-this-pc", "broken");
  await expect(card(p2).locator('ol[aria-label="入れ直しの手順"] li').first()).toHaveText(
    "画面右下の Kaname の印を右クリック →「終了」で Bridge を止める",
  );
  await card(p2).getByRole("button", { name: "Windows 用を受け取る" }).click();
  await expect.poll(() => m2.downloads.map((d) => d.os)).toEqual(["win"]);
  await p2.close();
});

test("K1512-UI-016 前に見た Bridge が閉じている：小窓は開かない・Bridge を開く（kaname-bridge://open）・＋ PC をつなぐは出さない・開いたら同じ版のカード", async ({
  page,
}) => {
  await remember(page, { seen: true });
  const m = await mockApi(page);
  m.latest = release("same");
  await open(page);
  await expect(card(page)).toHaveAttribute("data-this-pc", "closed");
  await expect(dialog(page)).toHaveCount(0);
  // PM の決め P27：確かめた下絵 v105-installed-closed は「＋ PC をつなぐ」を出さない
  await expect(page.locator(BODY).getByRole("button", { name: "＋ PC をつなぐ" })).toHaveCount(0);
  await card(page).getByRole("button", { name: "Bridge を開く" }).click();
  await expect(wakeFrames(page)).toHaveCount(1);
  m.local.ping = ping();
  await expect(card(page)).toHaveAttribute("data-this-pc", "same", WAIT);
});

test("K1512-UI-017 別のアカウントとつながっている Bridge：切り替えるで /pair の 2 回目に switch: true", async ({
  page,
}) => {
  const m = await mockApi(page);
  m.local.ping = ping();
  m.latest = release("same");
  m.local.pair = (b) =>
    b["switch"]
      ? { status: 201, body: { ok: true } }
      : { status: 409, body: { reason: "other_account", message: "この PC の Bridge は、すでに別のアカウントでつながっています。" } };
  await open(page);
  await card(page).getByRole("button", { name: "この PC の Bridge につなぐ" }).click();
  await expect(card(page)).toHaveAttribute("data-this-pc", "other-account");
  await expect(card(page)).toContainText("この PC の Bridge（v1.0.5・最新）は、別のアカウントとつながっています。");
  await card(page).getByRole("button", { name: "このアカウントに切り替える" }).click();
  await expect.poll(() => m.local.pairs.length).toBe(2);
  expect(m.local.pairs[0]?.["switch"]).toBeUndefined();
  expect(m.local.pairs[1]?.["switch"]).toBe(true);
});

test("K1512-UI-018 Bridge の窓の中：自分でつなぎ、確かめの文と行の進み（verify checking で [済み・済み・いま]）。使えるになると文が消える", async ({
  page,
}) => {
  await setUa(page, BRIDGE_WIN_UA);
  const m = await mockApi(page);
  m.local.ping = ping({ device_id: D1 });
  await open(page);
  await expect.poll(() => m.local.pairs.length).toBe(1);
  m.devices = [mac({ ...checking(), verified_at: null })];
  await expect(page.locator(`${BODY} p.k-pc-note[role="status"]`)).toHaveText(APP_CHECKING, WAIT);
  await expect(dialog(page)).toHaveCount(0);
  await expect(card(page)).toHaveCount(0);
  await expect(pill(page)).toHaveText("確かめています");
  await expect(row(page).locator(".k-pc-detail")).toHaveText("この PC ・ Bridge v1.0.5");
  await expect(steps(row(page))).toBeVisible();
  // Bridge が確かめの AI を動かし始めた（/ping の verify checking）→ 2 段目は済み（下絵 v105-app-checking・P27）
  m.local.ping = ping({ device_id: D1, verify: "checking" });
  await expect.poll(() => stateOf(steps(row(page))), WAIT).toEqual(["done", "done", "now"]);
  m.devices = [mac()];
  await expect(page.locator(`${BODY} p.k-pc-note[role="status"]`)).toHaveCount(0, WAIT);
});

// ---------------------------------------------------------------- 見続ける

test("K1512-UI-019 使える 2 台：札「使える」・確かめた時刻・使った量。上の知らせは無く、開発用の口 38618 は呼ばない", async ({
  page,
}) => {
  const m = await mockApi(page, [mac(), mini()]);
  await open(page);
  await expect(pill(page)).toHaveText("使える");
  await expect(pill(page, MINI)).toHaveText("使える");
  expect(await pill(page).evaluate((e) => e.getAttribute("data-tone"))).toBe("success");
  await expect(row(page).locator(".k-pc-detail")).toHaveText("12/06 14:02 に確かめた ・ Bridge v1.0.5");
  await expect(row(page, MINI).locator(".k-pc-detail")).toHaveText("12/06 13:58 に確かめた ・ Bridge v1.0.5");
  await expect(page.locator(`${BODY} .k-pc-usage`)).toBeVisible();
  await expect(page.locator(`${BODY} .k-callout`)).toHaveCount(0);
  expect(m.devCalls).toBe(0);
});

test("K1512-UI-020 見続けていて、この PC の行が切れた：上の知らせ・つなぎ直す（kaname-bridge://open）・Bridge を起こすは出ない", async ({
  page,
}) => {
  const m = await mockApi(page, [mac(), mini()]);
  m.local.ping = ping({ connected: true, device_id: D1 });
  await open(page);
  await expect(pill(page)).toHaveText("使える");
  m.local.ping = null;
  m.devices = [mac(lost()), mini()];
  const note = page.locator(`${BODY} .k-callout`);
  await expect(note.locator(".k-callout-title")).toHaveText("高本の MacBook と切れました", WAIT);
  await expect(note).toContainText(LOST_BODY);
  await expect(pill(page)).toHaveText("切れている");
  await expect(row(page).locator('[data-act="reconnect"]')).toHaveText("つなぎ直す");
  await expect(page.locator(`${BODY} [data-act="wake"]`)).toHaveCount(0);
  await row(page).locator('[data-act="reconnect"]').click();
  await expect(wakeFrames(page)).toHaveCount(1);
});

test("K1512-UI-021 見続けていて、ほかの PC の行が切れた：知らせ・ボタンなし・その PC で開く 1 行。その行を外すと知らせが消える", async ({
  page,
}) => {
  await remember(page, { device: D1 });
  const m = await mockApi(page, [mac(), mini()]);
  await open(page);
  await expect(pill(page, MINI)).toHaveText("使える");
  m.devices = [mac(), mini(lost())];
  await expect(page.locator(`${BODY} .k-callout-title`)).toHaveText("事務所の Mac mini と切れました", WAIT);
  const r = row(page, MINI);
  await expect(r.locator('[data-act="reconnect"], [data-act="wake"]')).toHaveCount(0);
  await expect(r).toContainText(
    "この画面からはつなぎ直せません。事務所の Mac mini を起こして Bridge を開くと、自分でつなぎ直します",
  );
  // 切れた行を外す（一覧から消える）→ 行の無い知らせは残さない
  m.devices = [mac()];
  await expect(page.locator(`${BODY} .k-callout`)).toHaveCount(0, WAIT);
});

test("K1512-UI-022 開いた時にもう切れている行：上の知らせは出さない・札と直し方の箱", async ({ page }) => {
  await mockApi(page, [mac(lost()), mini()]);
  await open(page);
  await expect(pill(page)).toHaveText("切れている");
  await expect(row(page).locator(".k-pc-fix")).toBeVisible();
  await expect(page.locator(`${BODY} .k-callout`)).toHaveCount(0);
});

test("K1512-UI-023 切れた後につなぎ直している：補足「つなぎ直しています」・進み・上の知らせが消える", async ({ page }) => {
  const m = await mockApi(page, [mac(), mini()]);
  await open(page);
  m.devices = [mac(lost()), mini()];
  await expect(page.locator(`${BODY} .k-callout`)).toHaveCount(1, WAIT);
  m.devices = [mac(checking()), mini()];
  await expect(row(page).locator(".k-pc-detail")).toHaveText("つなぎ直しています ・ Bridge v1.0.5", WAIT);
  await expect(steps(row(page))).toBeVisible();
  await expect(page.locator(`${BODY} .k-callout`)).toHaveCount(0);
});

test("K1512-UI-024 古い Bridge（usable old・protocol 5）：使えない・E-CONN-019 の文・入れ直す区画。進みは出さない", async ({
  page,
}) => {
  await mockApi(page, [mac({ usable: "old", protocol: 5, verified_at: null, probe: null, version: "0.9.4" })]);
  await open(page);
  await expect(pill(page)).toHaveText("使えない");
  await expect(row(page).getByRole("alert").filter({ hasText: msg("E-CONN-019") })).toBeVisible();
  await expect(row(page).locator('[data-part="bridge-reinstall"]')).toHaveCount(1);
  await expect(steps(row(page))).toHaveCount(0);
});

test("K1512-UI-025 口が usable を返さない（K-1510 の前の答え）：前の札・前の補足・Bridge を起こす・つながっています", async ({
  page,
}) => {
  const old = (d: Dev): Dev => {
    const { usable: _u, verified_at: _v, protocol: _p, probe: _r, ...rest } = d;
    return rest as Dev;
  };
  await mockApi(page, [
    old(mac({ version: "0.9.4" })),
    old(mini({ state: "asleep", last_seen_at: "2026-11-15T00:02:00Z" })),
  ]);
  await open(page);
  await expect(pill(page)).toHaveText("つながっている");
  await expect(pill(page, MINI)).toHaveText("切れている");
  await expect(row(page).locator(".k-pc-detail")).toHaveText("11/02 につないだ ・ Kaname の常駐アプリ v0.9.4");
  await expect(row(page, MINI).getByRole("button", { name: "Bridge を起こす" })).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: /^つながっています：高本の MacBook/ })).toBeAttached();
  await expect(page.locator(`${BODY} ol[aria-label="1 往復の確かめ"]`)).toHaveCount(0);
  await expect(page.locator(`${BODY} .k-callout`)).toHaveCount(0);
});

test("K1512-UI-026 スマホで開く：小窓は開かず、＋ PC をつなぐは押せない形と理由・札は使える", async ({ page }) => {
  await setUa(page, IPHONE_UA, 5);
  const m = await mockApi(page, [mac(), mini()]);
  await page.setViewportSize({ width: 375, height: 812 });
  expect((await page.goto("/setup/bridge"))?.status()).toBe(200);
  await expect(pill(page)).toHaveText("使える");
  await expect(pill(page, MINI)).toHaveText("使える");
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.locator(`${BODY}`)).toContainText("つなぐ PC で、この画面を開いてください");
  expect(m.codes).toBe(0);
  expect(m.downloads).toEqual([]);
});

test("K1512-UI-027 一覧の読み込み中と失敗：止めている間は読み込み中・503 は E-PAGE-007 とやり直す", async ({ page }) => {
  const m = await mockApi(page);
  m.listHold = gate();
  await open(page);
  await expect(page.locator(`${BODY} [data-state="loading"], ${BODY} [aria-busy="true"]`).first()).toBeAttached();
  m.listStatus = 503;
  m.listHold.open();
  m.listHold = null;
  await expect(page.locator(BODY)).toContainText(msg("E-PAGE-007"), WAIT);
  await expect(page.locator(`${BODY} .k-state[data-state="error"] button`).first()).toBeVisible();
});

test("K1512-UI-028 幅 320〜1440：小窓の確かめ中・置き換え中のカード・通らなかった行で横のはみ出し 0、押す物は 24px 以上", async ({
  page,
}) => {
  test.setTimeout(180_000);
  const bad: string[] = [];
  const size = async (p: Page, name: string, w: number, loc: ReturnType<Page["locator"]>) => {
    const r = (await loc.first().boundingBox())!;
    if (!r || r.width < 24 || r.height < 24) bad.push(`幅 ${w}：${name} ${r?.width}×${r?.height}`);
    const o = await overflowX(p);
    if (o !== 0) bad.push(`幅 ${w}：${name} の時の横のはみ出し ${o}`);
  };
  for (const w of [320, 375, 768, 1024, 1440]) {
    const a = await page.context().newPage();
    await setUa(a, MAC_UA);
    const ma = await mockApi(a);
    await open(a, w, 812);
    await size(a, "Mac 用を受け取る", w, step(a, 0).locator('[data-take="mac"]'));
    ma.devices = [mac({ ...checking(), verified_at: null })];
    await expect(steps(step(a, 2))).toBeVisible(WAIT);
    await size(a, "小窓の確かめ中", w, step(a, 2).locator(".k-step-dot"));
    await a.close();

    const b = await page.context().newPage();
    const mb = await mockApi(b);
    mb.local.ping = ping({ version: "0.9.4" });
    mb.latest = release("old");
    mb.local.progress = UPDATING("now", "todo");
    await open(b, w, 812);
    await size(b, "最新に置き換えてつなぐ", w, card(b).getByRole("button", { name: "最新に置き換えてつなぐ" }));
    await card(b).getByRole("button", { name: "最新に置き換えてつなぐ" }).click();
    await expect(card(b)).toHaveAttribute("data-this-pc", "updating");
    await size(b, "置き換え中のボタン", w, card(b).locator(".k-pc-btn"));
    await b.close();

    const c = await page.context().newPage();
    await mockApi(c, [mac({ ...failed(), health: [LOGIN_NG] })]);
    await open(c, w, 812);
    await size(c, "もう一度確かめる", w, again(row(c)));
    await c.close();
  }
  expect(bad, bad.join("\n")).toEqual([]);
});

test("K1512-UI-029 キーボード：受け取るボタンに焦点 → Enter・通らなかった行の「もう一度確かめる」に焦点 → Enter", async ({
  page,
}) => {
  await setUa(page, MAC_UA);
  const m = await mockApi(page);
  await open(page);
  await step(page, 0).locator('[data-take="mac"]').focus();
  await page.keyboard.press("Enter");
  await expect.poll(() => m.downloads.map((d) => d.os)).toEqual(["mac"]);

  const p2 = await page.context().newPage();
  const m2 = await mockApi(p2, [mac({ ...failed(), health: [] })]);
  await open(p2);
  await again(row(p2)).focus();
  await p2.keyboard.press("Enter");
  await expect.poll(() => m2.probes.length).toBe(1);
  await p2.close();
});

for (const [id, c] of Object.entries(DRIVE)) {
  for (const w of MATCH_WIDTHS) {
    test(`K1512-UI-001 ${id} 幅 ${w}：札・補足・進み・この PC のカード・小窓の段の中身・上の知らせの値がモック /dev/mock/f3-pc/${id} と同じ（共通の道具 matchMock）`, async ({
      browser,
    }) => {
      test.setTimeout(60_000);
      const opts = { pairs: pairs(), base: "/dev/mock/f3-pc", blur: true, skip: c.skip ?? [] } as MatchOptions;
      const { rows: got, bad } = await matchMock(
        browser,
        id,
        w,
        async (page) => {
          if (c.ua) await setUa(page, c.ua, c.touch ?? 0);
          if (c.seen || c.device) await remember(page, { seen: c.seen ?? false, ...(c.device ? { device: c.device } : {}) });
          const m = await mockApi(page);
          await page.setViewportSize({ width: w, height: w === 375 ? 812 : 900 });
          await c.act(page, m);
          await page.evaluate(() => window.scrollTo(0, 0));
        },
        opts,
      );
      expect(got.length, "比べた役がある").toBeGreaterThan(1);
      expect(bad).toEqual([]);
    });
  }
}
