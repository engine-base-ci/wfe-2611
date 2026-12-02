// K-1318「メンバーとワークスペースの設定の画面（F10）の本人確認の取り直しを、決める所（StepUp）に替える」の画面の試験（実 Chrome）。
//   v1.0.1 のバグ（K-1316 の続き）：確かめ方を決める数行が F10 の 10 か所に写され、getMySecurity が読めないと黙ってパスワード扱いにしていた。
//   直した後は、読めないときに「読めませんでした」と［もう一度］を出し、パスキーだけの人には［パスキーで確かめる］を出す（answer=8d027f9f5b17）。
//   代表の画面はメンバーの詳細の「一時的に止める」（features/F10/member/use-member-state.ts）。ログイン・外枠・役は本物（signupViaApi）。
//   口は網の手前で差し替える（f10-kit.ts・K-818）。固定の待ちは使わない。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。行 ID は 11_tickets/K-1318.md の表と 1 対 1
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import { signupViaApi } from "../_lib/api";
import { ID, WS_NAME, err, mockApi, ok, openAt, passStepUp, stepDlg, toast, type Api } from "./f10-kit";
import { expectDisabled } from "../_lib/hydrated";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../../../..");
const ERRORS = (
  JSON.parse(readFileSync(join(ROOT, "07_qa/test-specs/errors.json"), "utf8")) as {
    errors: { id: string; message?: string }[];
  }
).errors;
const msg = (id: string): string => ERRORS.find((e) => e.id === id)?.message ?? `(${id} が errors.json に無い)`;

const PATH = `/members/${ID.suzuki}`;
const stopDlg = (page: Page) =>
  page.getByRole("alertdialog", { name: "鈴木 一郎 さんを一時的に止めますか", exact: true });
const stopBtn = (page: Page) => page.getByRole("button", { name: "一時的に止める", exact: true });
const stateBody = (c: { id: string }) => ok({ member_id: c.id, suspended: true, suspended_at: "2026-11-23T09:00:00Z" });
const SEC = { passkeys: [], backup_codes_left: null, two_factor_required: false, mfa_pending: false };

let owner: Awaited<ReturnType<typeof signupViaApi>>;
test.beforeAll(async () => {
  owner = await signupViaApi(WS_NAME);
});

/** 詳細を開き「一時的に止める」→ 口が 403 STEP_UP_REQUIRED → 取り直しの小窓が開くところまで */
async function stopNeedsStepUp(page: Page): Promise<Api> {
  const mk = await mockApi(page);
  mk.set("suspend", stateBody);
  mk.queue("suspend", err(403, "STEP_UP_REQUIRED"));
  return mk;
}
async function go(page: Page, mk: Api): Promise<Api> {
  await openAt(page, owner.token, PATH, 1440);
  await expect(page.locator("main h1, section h1").first()).toBeVisible();
  await stopBtn(page).click();
  await stopDlg(page).getByRole("button", { name: "本人確認して止める", exact: true }).click();
  await expect(stepDlg(page)).toContainText("鈴木 一郎 を一時的に止める前に、本人か確かめます");
  return mk;
}

test.describe("K-1318 メンバーの画面の本人確認の取り直し", () => {
  test("K1318-UI-001 パスキーだけの人（has_password:false）：小窓に［パスキーで確かめる］・パスワードの欄が無い・読んだのは 1 回・stepUp はまだ 0", async ({
    page,
  }) => {
    const mk = await stopNeedsStepUp(page);
    mk.set("security", () => ok({ ...SEC, has_password: false, two_factor: false }));
    await go(page, mk);
    await expect(stepDlg(page).getByRole("button", { name: "パスキーで確かめる", exact: true })).toBeVisible();
    await expect(stepDlg(page).getByLabel("パスワード", { exact: true })).toHaveCount(0);
    await expect.poll(() => mk.count("security")).toBe(1);
    expect(mk.count("stepUp")).toBe(0);
  });

  test("K1318-UI-002 パスワードと 2 段階の人：パスワードの欄と「認証アプリの 6 けた」の枠が出る", async ({ page }) => {
    const mk = await stopNeedsStepUp(page);
    mk.set("security", () => ok({ ...SEC, has_password: true, two_factor: true }));
    await go(page, mk);
    await expect(stepDlg(page).getByLabel("パスワード", { exact: true })).toBeVisible();
    await expect(stepDlg(page).getByText("認証アプリの 6 けた", { exact: true })).toBeVisible();
  });

  test("K1318-UI-003 読めない（getMySecurity が 403 FORBIDDEN）：E-AUTH-023 の字の alert と［もう一度］・パスワードの欄は出さない → ［もう一度］で読めると（パスワードの人）パスワードで確かめ、同じ口をもう 1 回だけ → 知らせ", async ({
    page,
  }) => {
    const mk = await stopNeedsStepUp(page);
    mk.queue("security", err(403, "FORBIDDEN"));
    await go(page, mk);
    await expect(stepDlg(page).getByRole("alert")).toHaveText(msg("E-AUTH-023"));
    await expect(stepDlg(page).getByLabel("パスワード", { exact: true })).toHaveCount(0);
    expect(mk.count("stepUp")).toBe(0);
    await stepDlg(page).getByRole("button", { name: "もう一度", exact: true }).click();
    await passStepUp(page);
    await expect(toast(page)).toBeVisible();
    await expect.poll(() => mk.count("security")).toBe(2);
    await expect.poll(() => mk.count("stepUp")).toBe(1);
    await expect.poll(() => mk.count("suspend")).toBe(2);
  });

  test("K1318-UI-004 読めない（getMySecurity が 503）：E-AUTH-023 の alert・［確かめる］も［パスキーで確かめる］も無い・止める口はやり直さない", async ({
    page,
  }) => {
    const mk = await stopNeedsStepUp(page);
    mk.queue("security", err(503, "E-PAGE-003"));
    await go(page, mk);
    await expect(stepDlg(page).getByRole("alert")).toHaveText(msg("E-AUTH-023"));
    await expect(stepDlg(page).getByRole("button", { name: "確かめる", exact: true })).toHaveCount(0);
    await expect(stepDlg(page).getByRole("button", { name: "パスキーで確かめる", exact: true })).toHaveCount(0);
    await expect.poll(() => mk.count("suspend")).toBe(1);
  });

  test("K1318-UI-005 読んでいる間：小窓に「確かめ方を読んでいます」・［確かめる］は押せない形で、パスワードの欄はまだ出ない → 読み終わると字が消え、欄が出て押せる", async ({
    page,
  }) => {
    const mk = await stopNeedsStepUp(page);
    const release = mk.hold("security");
    await go(page, mk);
    await expect(stepDlg(page)).toContainText("確かめ方を読んでいます");
    await expect(stepDlg(page).getByLabel("パスワード", { exact: true })).toHaveCount(0);
    await expectDisabled(stepDlg(page).getByRole("button", { name: "確かめる", exact: true }));
    release();
    await expect(stepDlg(page).getByLabel("パスワード", { exact: true })).toBeVisible();
    await expect(stepDlg(page).getByRole("button", { name: "確かめる", exact: true })).toBeEnabled();
    await expect(stepDlg(page)).not.toContainText("確かめ方を読んでいます");
  });
});
