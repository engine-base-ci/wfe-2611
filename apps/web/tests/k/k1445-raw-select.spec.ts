// K-1445「素の select を共通の選ぶ欄 KSelect に：招く（F10/invite/views.tsx の グループ・役割）・ゲストのグループ（guest-group-views.tsx の
//   ゲストのグループ・依頼が届く社内のグループ）・運営の一覧の 並び（F12/ops/views-list.tsx）・自分の AI の 許可の既定（components/ai/settings.tsx）」の試験
//   （実 Chrome と、ファイルを読む試験・実装より先に積む）。D-128.191・要望 R3。
//   的：下絵の置き場 /dev/mock/f8（inv-dialog）・/dev/mock/f11（mb-add・mb-add-pick・mb-group-new）・/dev/mock/f12-ops（op-list）は口を呼ばない（網の手前で 599）。
//   許可の既定だけは見本の頁 /dev/ai-settings を本物の口と DB で開く（K-725 と同じ入り方）。選ぶ欄の操作は tests/_lib/kselect.ts（K-1435）。
//   固定の待ちは使わない。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { loginAs, setupStep, signupViaApi } from "../_lib/api";
import { kList, kOptions, kPick } from "../_lib/kselect";

const WEB = join(dirname(fileURLToPath(import.meta.url)), "../..");
const SRC = (p: string) => readFileSync(join(WEB, p), "utf8").replace(/\/\/.*$/gm, "");
const FILES = [
  "features/F10/invite/views.tsx",
  "features/F10/invite/guest-group-views.tsx",
  "features/F12/ops/views-list.tsx",
  "components/ai/settings.tsx",
];
const SEIKO = "セイコー株式会社（ゲスト）";
const KYOGI = "京蟻システム株式会社（ゲスト）";
const NEW_GROUP = "＋ 新しいゲストのグループを作る";

async function mock(page: Page, path: string, width = 1440): Promise<string[]> {
  const calls: string[] = [];
  await page.route(/127\.0\.0\.1:38617/, (route) => route.fulfill({ status: 404, body: "" }));
  await page.route(/\/api\//, (route) => {
    calls.push(`${route.request().method()} ${new URL(route.request().url()).pathname}`);
    return route.fulfill({ status: 599, body: "" });
  });
  await page.setViewportSize({ width, height: 900 });
  expect((await page.goto(path))?.status()).toBe(200);
  return calls;
}
const dlg = (page: Page): Locator => page.getByRole("dialog");
const box = (scope: Locator | Page, name: string | RegExp): Locator =>
  scope.getByRole("combobox", typeof name === "string" ? { name, exact: true } : { name });
const isK = (l: Locator) => expect(l).toHaveClass(/\bk-kselect-trigger\b/);

test('K1445-MK-001 ファイル：招く・ゲストのグループ・運営の一覧・自分の AI の設定の 4 つに素の <select>・<option> が無く、KSelect を使う。ゲストのグループの手描きの一覧（role="listbox" の .k-select-popup）も無い', () => {
  for (const f of FILES) {
    const s = SRC(f);
    expect(s, f).not.toMatch(/<select\b/);
    expect(s, f).not.toMatch(/<option\b/);
    expect(s, f).toMatch(/\bKSelect\b/);
  }
  expect(SRC("features/F10/invite/guest-group-views.tsx")).not.toMatch(/role="listbox"/);
});

test("K1445-UI-001 メンバーを招く小窓（/dev/mock/f8/inv-dialog・幅 1440）：グループ「営業」・役割「メンバー」は KSelect。役割を開くと メンバー・マネージャー・閲覧のみ・管理者・ゲスト、管理者を押すと一覧は閉じ、小窓は開いたまま。口は 0 回（押した値が引き金に出ることは本物の頁の k420・K-1435 が見る）", async ({
  page,
}) => {
  const calls = await mock(page, "/dev/mock/f8/inv-dialog");
  const g = box(dlg(page), "グループ");
  const r = box(dlg(page), "役割");
  await isK(g);
  await isK(r);
  await expect(g).toHaveText("営業");
  await expect(r).toHaveText("メンバー");
  expect(await kOptions(page, g)).toEqual(["営業", "受託開発"]);
  expect(await kOptions(page, r)).toEqual(["メンバー", "マネージャー", "閲覧のみ", "管理者", "ゲスト"]);
  await kPick(page, r, "管理者");
  await expect(kList(page)).toBeHidden();
  await expect(dlg(page)).toBeVisible();
  expect(calls).toEqual([]);
});

test("K1445-UI-002 ゲストを招く小窓（/dev/mock/f11/mb-add）：役割「ゲスト」・ゲストのグループ（名前は「ゲストのグループ 必須」）は KSelect で「セイコー株式会社（ゲスト）」。開くと セイコー・京蟻・最後に「＋ 新しいゲストのグループを作る」", async ({
  page,
}) => {
  await mock(page, "/dev/mock/f11/mb-add");
  await expect(box(dlg(page), "役割")).toHaveText("ゲスト");
  const gg = box(dlg(page), "ゲストのグループ 必須");
  await isK(gg);
  await expect(gg).toHaveText(SEIKO);
  expect(await kOptions(page, gg)).toEqual([SEIKO, KYOGI, NEW_GROUP]);
});

test("K1445-UI-003 選び肢を開いた形（/dev/mock/f11/mb-add-pick）：開いたまま描け、一覧は KSelect の箱 1 つ（.k-kselect-popup）で、セイコーだけ aria-selected=true・最後は「＋ 新しいゲストのグループを作る」。手描きの一覧は無い", async ({
  page,
}) => {
  await mock(page, "/dev/mock/f11/mb-add-pick");
  await expect(kList(page)).toBeVisible();
  await expect(page.getByRole("listbox")).toHaveCount(1);
  await expect(page.locator(".k-select-popup[role='listbox']")).toHaveCount(0);
  const opts = kList(page).getByRole("option");
  await expect(opts).toHaveText([SEIKO, KYOGI, NEW_GROUP]);
  await expect(kList(page).getByRole("option", { name: SEIKO, exact: true })).toHaveAttribute("aria-selected", "true");
  await expect(kList(page).locator('[role="option"][aria-selected="true"]')).toHaveCount(1);
});

test("K1445-UI-004 ゲストのグループを作る小窓（/dev/mock/f11/mb-group-new）：依頼が届く社内のグループ（名前「依頼が届く社内のグループ 必須」）は KSelect で先頭の「営業」を見せ、開くと 営業・受託開発・経理", async ({
  page,
}) => {
  await mock(page, "/dev/mock/f11/mb-group-new");
  const inbox = box(dlg(page), "依頼が届く社内のグループ 必須");
  await isK(inbox);
  await expect(inbox).toHaveText("営業");
  expect(await kOptions(page, inbox)).toEqual(["営業", "受託開発", "経理"]);
});

test("K1445-UI-005 小窓の中で開いた一覧（幅 375）：招く小窓の役割の一覧の項目の真ん中でいちばん上は箱の中（小窓の裏に隠れない）・箱は左右とも画面の端から 16px 以上・横溢れ 0", async ({
  page,
}) => {
  await mock(page, "/dev/mock/f8/inv-dialog", 375);
  await box(dlg(page), "役割").click();
  const opt = kList(page).getByRole("option").first();
  await expect(opt).toBeVisible();
  const r = await opt.evaluate((e) => {
    const b = e.getBoundingClientRect();
    const top = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
    const pop = e.closest(".k-kselect-popup")!.getBoundingClientRect();
    return {
      top: Boolean(top && (top === e || e.contains(top))),
      left: pop.left,
      right: document.documentElement.clientWidth - pop.right,
      over: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  });
  expect(r.top).toBe(true);
  expect(r.left).toBeGreaterThanOrEqual(15.5);
  expect(r.right).toBeGreaterThanOrEqual(15.5);
  expect(r.over).toBeLessThanOrEqual(0);
});

test("K1445-UI-006 運営の一覧（/dev/mock/f12-ops/op-list）：並びは KSelect で「気にかけるを上に」。開くと 気にかけるを上に・人数・今月の実行", async ({
  page,
}) => {
  await mock(page, "/dev/mock/f12-ops/op-list");
  const s = box(page, "並び");
  await isK(s);
  await expect(s).toHaveText("気にかけるを上に");
  expect(await kOptions(page, s)).toEqual(["気にかけるを上に", "人数", "今月の実行"]);
});

test("K1445-UI-007 自分の AI の 許可の既定（/dev/ai-settings・本物の口）：KSelect で「毎回聞く」。開くと 毎回聞く・編集は自動・自動で判断・計画だけ（全部許可は無い）。編集は自動を押すと口 /agent/default-mode が 200 で、知らせ「許可の既定を変えました（次に話すときから）」・読み直しても「編集は自動」", async ({
  page,
}) => {
  const u = await signupViaApi();
  await setupStep(u.memberId, 6);
  await loginAs(page, u.token);
  await page.setViewportSize({ width: 1440, height: 900 });
  expect((await page.goto("/dev/ai-settings"))?.status()).toBe(200);
  const part = page.locator('[data-part="always-allow"]');
  await expect(part).toBeVisible({ timeout: 15_000 });
  const m = box(part, "許可の既定");
  await isK(m);
  await expect(m).toHaveText("毎回聞く");
  expect(await kOptions(page, m)).toEqual(["毎回聞く", "編集は自動", "自動で判断", "計画だけ"]);
  const res = page.waitForResponse(
    (r) => r.request().method() === "POST" && /\/agent\/default-mode$/.test(new URL(r.url()).pathname),
  );
  await kPick(page, m, "編集は自動");
  expect((await res).status()).toBe(200);
  await expect(page.getByText("許可の既定を変えました（次に話すときから）", { exact: true })).toBeVisible();
  await page.reload();
  await expect(box(page.locator('[data-part="always-allow"]'), "許可の既定")).toHaveText("編集は自動", {
    timeout: 15_000,
  });
});
