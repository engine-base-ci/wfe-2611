// K-1319「顧客の画面（預けたログイン情報・PC を外す・プランを変える）の本人確認の取り直しを、決める所（StepUp）に替える」の画面の試験（実 Chrome）。
//   v1.0.1 のバグ（K-1316 の続き）：確かめ方を決める数行が画面ごとに写され、getMySecurity が読めないと黙ってパスワード扱い（{}）にしていた。
//   パスキーだけの人は、読めないときにパスワードの欄を出されて先へ進めない。直した後は、読めないときに「読めませんでした」と［もう一度］を出す（answer=8d027f9f5b17）。
//   代表の画面はプランを変える（features/F12/billing/plan-row.tsx）。ログイン・外枠・役は本物（signupViaApi・loginAs）。
//   プランの口と本人確認の口だけを網の手前で差し替える（billing-mock.ts・K-960）。固定の待ちは使わない。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。行 ID は 11_tickets/K-1319.md の表と 1 対 1
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import { PW, loginAs, signupViaApi } from "../_lib/api";
import { expectArrived } from "../_lib/arrive";
import { err, mockBilling, type BMock } from "./billing-mock";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../../../..");
const ERRORS = (
  JSON.parse(readFileSync(join(ROOT, "07_qa/test-specs/errors.json"), "utf8")) as {
    errors: { id: string; message?: string }[];
  }
).errors;
const msg = (id: string): string => ERRORS.find((e) => e.id === id)?.message ?? `(${id} が errors.json に無い)`;

const HOME = "/settings/company";
const NOW = new Date("2025-11-22T03:00:00Z");
const card = (page: Page) => page.getByRole("region", { name: "プランと支払い", exact: true });
const planDlg = (page: Page) => page.getByRole("dialog", { name: "プランを変える", exact: true });
const upDlg = (page: Page) => page.getByRole("alertdialog", { name: "ビジネス に上げる", exact: true });
const stepDlg = (page: Page) => page.getByRole("dialog", { name: "本人か確かめます", exact: true });

let owner: Awaited<ReturnType<typeof signupViaApi>>;
test.beforeAll(async () => {
  owner = await signupViaApi("株式会社ENGINE BASE");
});

/** プランを「ビジネス」に上げる → 口が 403 STEP_UP_REQUIRED → 取り直しの小窓が開くところまで */
async function upNeedsStepUp(page: Page, mk: BMock): Promise<void> {
  mk.script("plan", err(403, "STEP_UP_REQUIRED"));
  await page.clock.setFixedTime(NOW);
  await page.setViewportSize({ width: 1440, height: 900 });
  await loginAs(page, owner.token);
  await page.goto(HOME);
  await expect(card(page)).toBeVisible();
  await card(page).getByRole("button", { name: "プランを変える", exact: true }).click();
  await planDlg(page)
    .locator("li.k-ub-plan", { hasText: "ビジネス" })
    .getByRole("button", { name: "このプランにする", exact: true })
    .click();
  await upDlg(page).getByRole("button", { name: "上げる", exact: true }).click();
  await expect(stepDlg(page)).toBeVisible();
}
const planBodies = (mk: BMock) => mk.calls.filter((c) => c.op === "plan").map((c) => c.body);

test.describe("K-1319 顧客の本人確認の取り直し（プランを変える）", () => {
  test("K1319-UI-001 パスキーだけの人（getMySecurity が has_password:false）：小窓に［パスキーで確かめる］・パスワードの欄と［確かめる］が無い・読んだのは 1 回・まだ stepUp を送らない", async ({
    page,
  }) => {
    const mk = await mockBilling(page, { password: false });
    await upNeedsStepUp(page, mk);
    await expect(stepDlg(page).getByRole("button", { name: "パスキーで確かめる", exact: true })).toBeVisible();
    await expect(stepDlg(page).getByLabel("パスワード", { exact: true })).toHaveCount(0);
    await expect(stepDlg(page).getByRole("button", { name: "確かめる", exact: true })).toHaveCount(0);
    await expect.poll(() => mk.count("security")).toBe(1);
    expect(mk.count("stepUp")).toBe(0);
  });

  test("K1319-UI-002 読めない（getMySecurity が 503）：小窓に E-AUTH-023 の字の alert と［もう一度］・パスワードの欄は出さない → ［もう一度］で 2 回目を読み（パスワードの人）→ パスワードで確かめると stepUp 1 回 → 同じプランでもう 1 回", async ({
    page,
  }) => {
    const mk = await mockBilling(page);
    mk.script("security", err(503, "E-PAGE-003"));
    await upNeedsStepUp(page, mk);
    await expect(stepDlg(page).getByRole("alert")).toHaveText(msg("E-AUTH-023"));
    await expect(stepDlg(page).getByLabel("パスワード", { exact: true })).toHaveCount(0);
    await expect(stepDlg(page).getByRole("button", { name: "パスキーで確かめる", exact: true })).toHaveCount(0);
    expect(mk.count("stepUp")).toBe(0);
    await stepDlg(page).getByRole("button", { name: "もう一度", exact: true }).click();
    await stepDlg(page).getByLabel("パスワード", { exact: true }).fill(PW);
    await expect.poll(() => mk.count("security")).toBe(2);
    await stepDlg(page).getByRole("button", { name: "確かめる", exact: true }).click();
    await expect(page.getByRole("status").filter({ hasText: "ビジネス に変えました" })).toBeVisible();
    await expect.poll(() => mk.count("stepUp")).toBe(1);
    await expect.poll(() => planBodies(mk)).toEqual([{ plan_key: "business" }, { plan_key: "business" }]);
  });

  test("K1319-UI-003 読めない（getMySecurity が 403 FORBIDDEN）：パスワードに倒さず E-AUTH-023 の alert と［もう一度］", async ({
    page,
  }) => {
    const mk = await mockBilling(page);
    mk.script("security", err(403, "FORBIDDEN"));
    await upNeedsStepUp(page, mk);
    await expect(stepDlg(page).getByRole("alert")).toHaveText(msg("E-AUTH-023"));
    await expect(stepDlg(page).getByLabel("パスワード", { exact: true })).toHaveCount(0);
    await expect(stepDlg(page).getByRole("button", { name: "もう一度", exact: true })).toBeVisible();
  });

  test("K1319-UI-004 網が切れた（getMySecurity が届かない）：E-AUTH-023 の alert と［もう一度］・パスワードの欄は出さない", async ({
    page,
  }) => {
    const mk = await mockBilling(page);
    mk.script("security", "network");
    await upNeedsStepUp(page, mk);
    await expect(stepDlg(page).getByRole("alert")).toHaveText(msg("E-AUTH-023"));
    await expect(stepDlg(page).getByLabel("パスワード", { exact: true })).toHaveCount(0);
  });

  test("K1319-UI-005 ログインが切れた（getMySecurity が 401）：小窓に E-PAGE-005 の字の alert・パスワードの欄は出さない・ログインの頁へ飛ばない", async ({
    page,
  }) => {
    const mk = await mockBilling(page);
    mk.script("security", err(401, "UNAUTHENTICATED"));
    await upNeedsStepUp(page, mk);
    await expect(stepDlg(page).getByRole("alert")).toHaveText(msg("E-PAGE-005"));
    await expect(stepDlg(page).getByLabel("パスワード", { exact: true })).toHaveCount(0);
    await expectArrived(page, new RegExp(`${HOME}$`));
  });

  test("K1319-UI-006 やめてから押し直す：取り直しの小窓を「やめる」→ もう一度上げる → 小窓が開き、getMySecurity は読み直さない（同じ頁の中では 1 回）", async ({
    page,
  }) => {
    const mk = await mockBilling(page);
    await upNeedsStepUp(page, mk);
    await stepDlg(page).getByLabel("パスワード", { exact: true }).waitFor();
    await stepDlg(page).getByRole("button", { name: "やめる", exact: true }).click();
    await expect(stepDlg(page)).toHaveCount(0);
    await card(page).getByRole("button", { name: "プランを変える", exact: true }).click();
    await planDlg(page)
      .locator("li.k-ub-plan", { hasText: "ビジネス" })
      .getByRole("button", { name: "このプランにする", exact: true })
      .click();
    await upDlg(page).getByRole("button", { name: "上げる", exact: true }).click();
    await stepDlg(page).getByLabel("パスワード", { exact: true }).waitFor();
    await expect.poll(() => mk.count("security")).toBe(1);
  });
});
