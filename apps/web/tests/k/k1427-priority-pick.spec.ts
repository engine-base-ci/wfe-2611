// v1.0.4 K-1427「作る面・詳細の優先度を、会社の優先度のマスタから選ぶ・出す（共通の選ぶ欄 KSelect と色と印の顔・理由が必須の段で理由の欄）」の試験
//   （実 Chrome・実装より先に積む）。正のモック：/dev/mock/v104-controls/create-priority-open（写し .ticket-flow/out/v1.0.4/controls/shots/create-priority-open*）。
//   作る面の表は開発用の頁 /dev/f4-items（items-mock.ts）と本物の作る画面 /tickets?new=1（create-mock.ts）。優先度の口は priorities-mock.ts（K-1426）。
//   選ぶ欄の部品（KSelect）と顔（Face）は K-1435・K-1434 の物。本人の Bridge は届かせない。固定の待ちは使わない。
//   テストはチケットを作る人が書き、実装する人は変えない
import { expect, test, type Page } from "@playwright/test";
import { loginAs, signupViaApi } from "../_lib/api";
import { fillRequired, loaded, mockCreate, openCreate, settledDetail } from "./create-mock";
import { KIND_A, choose, grid, mockFields, openHost, pairOf, sentFields } from "./items-mock";
import { mockPriorities, prioritiesTaka, type PrioA } from "./priorities-mock";

const make = (page: Page) => page.getByRole("button", { name: "作る", exact: true });
const pick = (page: Page) => grid(page).getByRole("combobox", { name: "優先度", exact: true });
const TOP: PrioA = {
  id: "0193c5a0-0000-7000-8000-00000000f104",
  key: "p-top",
  name: "最優先",
  color_key: "plum",
  dir: "up2",
  reason_required: false,
  is_default: false,
  position: 5,
  ticket_count: 0,
};
const MUST: PrioA = {
  ...TOP,
  id: "0193c5a0-0000-7000-8000-00000000f105",
  key: "p-must",
  name: "要確認",
  reason_required: true,
  position: 40,
  dir: "flat",
  color_key: "teal",
};
/** 開発用の作る面を、優先度の並び rows で開く（mockFields の後に足した差し替えが先に効く） */
async function host(page: Page, rows: PrioA[] = prioritiesTaka()) {
  await mockFields(page, { masters: { [KIND_A]: [] } });
  const mk = await mockPriorities(page, { rows });
  await openHost(page, { mode: "create" });
  return mk;
}

test("K1427-UI-001 選ぶ欄は共通の選ぶ欄（KSelect）で、開くとマスタの並び（高・中・低）の顔（色と印）が出る・既定は中で選ばれ、✓ が付く・優先度の口は 1 回", async ({
  page,
}) => {
  const mk = await host(page);
  await expect(pick(page)).toContainText("中");
  await expect(pick(page).locator(".k-face")).toHaveAttribute("data-f7-tone", "amber");
  await pick(page).click();
  await expect(page.getByRole("option")).toHaveText(["高", "中", "低"]);
  await expect(page.getByRole("option", { name: "高" }).locator(".k-face")).toHaveAttribute("data-f7-tone", "danger");
  await expect(page.getByRole("option", { name: "中" })).toHaveAttribute("aria-selected", "true");
  expect(mk.count("list")).toBe(1);
});

test("K1427-UI-002 会社が足した段と並び：最優先（position 5）が先頭・名前を直した中「普通」が既定のまま選ばれる・消した段（読みに無い段）は出ない", async ({
  page,
}) => {
  const rows = [TOP, ...prioritiesTaka().map((r) => (r.key === "mid" ? { ...r, name: "普通" } : r))].filter(
    (r) => r.key !== "low",
  );
  await host(page, rows);
  await expect(pick(page)).toContainText("普通");
  await pick(page).click();
  await expect(page.getByRole("option")).toHaveText(["最優先", "高", "普通"]);
  await page.getByRole("option", { name: "最優先" }).click();
  await expect(pick(page)).toContainText("最優先");
  await expect(grid(page).getByRole("textbox", { name: /にする理由$/ })).toHaveCount(0);
});

test("K1427-UI-003 理由が必須の段（高・足した要確認）を選ぶと、優先度の直ぐ後に「<名前>にする理由」（＊つき）が出て、空のまま作ると「優先度を<名前>にする理由を書いてください」で止まる・必須でない段に戻すと欄が消える", async ({
  page,
}) => {
  await host(page, [...prioritiesTaka(), MUST]);
  for (const name of ["高", "要確認"]) {
    await choose(grid(page), page, "優先度", name);
    await expect(pairOf(page, `${name}にする理由`).locator(".k-f4d-req-mark")).toHaveCount(1);
    await make(page).click();
    await expect(pairOf(page, `${name}にする理由`)).toContainText(`優先度を${name}にする理由を書いてください`);
    expect(await sentFields(page)).toBeNull();
  }
  await choose(grid(page), page, "優先度", "低");
  await expect(grid(page).getByRole("textbox", { name: /にする理由$/ })).toHaveCount(0);
});

test("K1427-UI-004 マスタで高の「理由を必須にする」を外した会社：高を選んでも理由の欄は出ない", async ({ page }) => {
  await host(
    page,
    prioritiesTaka().map((r) => (r.key === "high" ? { ...r, reason_required: false } : r)),
  );
  await choose(grid(page), page, "優先度", "高");
  await expect(grid(page).getByRole("textbox", { name: /にする理由$/ })).toHaveCount(0);
});

test("K1427-UI-005 優先度の口が読めない（503）：選ぶ欄は押せない形で「優先度を読めませんでした」と「もう一度読む」・押すと読み直して選べる（口 2 回）", async ({
  page,
}) => {
  await mockFields(page, { masters: { [KIND_A]: [] } });
  const mk = await mockPriorities(page);
  mk.script("list", { status: 503, body: { error: "unavailable", code: "E-PAGE-003" } });
  await openHost(page, { mode: "create" });
  await expect(pick(page)).toHaveAttribute("aria-disabled", "true");
  await expect(pairOf(page, "優先度")).toContainText("優先度を読めませんでした");
  await pairOf(page, "優先度").getByRole("button", { name: "もう一度読む", exact: true }).click();
  await expect(pick(page)).not.toHaveAttribute("aria-disabled", "true");
  await pick(page).click();
  await expect(page.getByRole("option")).toHaveText(["高", "中", "低"]);
  expect(mk.count("list")).toBe(2);
});

let owner: Awaited<ReturnType<typeof signupViaApi>>;
test.describe("本物の作る画面", () => {
  test.beforeAll(async () => {
    owner = await signupViaApi("株式会社ENGINE BASE");
  });
  async function openReal(page: Page, rows: PrioA[]) {
    const m = await mockCreate(page);
    await mockPriorities(page, { rows });
    await loginAs(page, owner.token);
    await openCreate(page);
    await loaded(page);
    return m;
  }
  test("K1427-UI-006 作る画面で足した段（最優先）を選んで作る：作る口の体の priority は key「p-top」・理由は送らない／要確認（必須）は理由つきで priority「p-must」と priority_reason", async ({
    page,
  }) => {
    const m = await openReal(page, [...prioritiesTaka(), TOP, MUST]);
    await fillRequired(page, "最優先で作る");
    await page.getByRole("combobox", { name: "優先度" }).click();
    await page.getByRole("option", { name: "最優先" }).click();
    await make(page).click();
    await expect.poll(() => m.creates.length).toBe(1);
    expect(m.creates[0]).toMatchObject({ priority: "p-top" });
    expect("priority_reason" in m.creates[0]!).toBe(false);
    await page.goto("/tickets?new=1");
    await loaded(page);
    await fillRequired(page, "要確認で作る");
    await page.getByRole("combobox", { name: "優先度" }).click();
    await page.getByRole("option", { name: "要確認" }).click();
    await page.getByRole("textbox", { name: "要確認にする理由", exact: true }).fill("先方の確認が要る");
    await make(page).click();
    await expect.poll(() => m.creates.length).toBe(2);
    expect(m.creates[1]).toMatchObject({ priority: "p-must", priority_reason: "先方の確認が要る" });
  });
  test("K1427-UI-007 作った後の詳細の右のパネル「優先度」は、作った段の顔（名前「最優先」・色 plum・二重の上向きの印）", async ({
    page,
  }) => {
    await openReal(page, [...prioritiesTaka(), TOP]);
    await fillRequired(page, "最優先で作る");
    await page.getByRole("combobox", { name: "優先度" }).click();
    await page.getByRole("option", { name: "最優先" }).click();
    await make(page).click();
    await settledDetail(page);
    const face = page
      .getByRole("complementary", { name: "チケットのパネル" })
      .locator(".k-face", { hasText: "最優先" });
    await expect(face).toBeVisible();
    await expect(face).toHaveAttribute("data-f7-tone", "plum");
  });
});

for (const w of [375, 768, 1440] as const) {
  test(`K1427-UI-008 幅 ${w}：優先度の選ぶ欄を開いた形がモック create-priority-open と同じ（欄と一覧の位置・大きさ・顔の字と色）・横のはみ出し 0`, async ({
    page,
    browser,
  }) => {
    const mock = await browser.newPage({
      viewport: { width: w, height: 900 },
      colorScheme: "light",
      reducedMotion: "reduce",
    });
    await mock.goto("/dev/mock/v104-controls/create-priority-open");
    const want = await mock.getByRole("option").allTextContents();
    const wantTone = await mock.getByRole("option").first().locator(".k-face").getAttribute("data-f7-tone");
    await mock.close();
    await page.setViewportSize({ width: w, height: 900 });
    await host(page);
    await pick(page).click();
    expect(await page.getByRole("option").allTextContents()).toEqual(want);
    expect(await page.getByRole("option").first().locator(".k-face").getAttribute("data-f7-tone")).toBe(wantTone);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(
      0,
    );
  });
}
