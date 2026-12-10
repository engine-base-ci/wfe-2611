// K-1518「運営の管理画面：プランごとに Claude から使える物（12 のまとまり）を変える（/ops/skills/plans/mcp）」の画面の試験（実 Chrome・実装より先に積む）。
//   正の絵：モック /dev/mock/f12-ops2 の oq-plan-mcp・oq-plan-mcp-*（13 状態・この葉が持ち主）。部品は features/F12/ops-plan-mcp（モックも同じ部品で描く）。
//   口は網の手前で差し替える（ops-mock.ts → ops-plans-mock.ts → ops-plan-mcp-mock.ts の順）。今は ops-plan-mcp-mock.ts の MCP_NOW に止める（page.clock）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。行 ID は 11_tickets/K-1518.md の表と 1 対 1
// 2026-12-08 PM14：700 行の決まりで切る段のうちに 2 つに分けた（k1518-plan-mcp.spec.ts と対）。試験の中身は動かしただけ・頭の準備は両方に写した。
import { expect, test, type Page } from "@playwright/test";
import { FORBIDDEN, strip } from "./f12-mock-kit";
import { local, mockOps, shellOf, signInOps } from "./ops-mock";
import { mockPlans, type PlansMock } from "./ops-plans-mock";
import {
  CAPS_A,
  CAPS_LATEST,
  CAPS_SAVED,
  CONFLICT_A,
  IMPACT_A,
  IMPACT_OPEN,
  MCP_HISTORY_A,
  MCP_NOW,
  MCP_PATH,
  REASON,
  SAVED_A,
  STEP_UP_A,
  capsOf,
  countMcp,
  mockPlanMcp,
  plansOf,
  type McpMock,
} from "./ops-plan-mcp-mock";
import { expectArrived } from "../_lib/arrive";

/** 横の溢れを数で測る（scrollWidth − clientWidth・0 より大きければ横に溢れている） */
const overflowX = (page: Page): Promise<number> =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

const HISTORY = "/ops/skills/plans/history";
const SAVE_LABEL = "本人確認をして保存する";
const OPEN_CONFIRM = "確かめて保存する…";

interface World {
  plans: PlansMock;
  mcp: McpMock;
}
async function open(
  page: Page,
  baseURL: string | undefined,
  path = MCP_PATH,
  setup?: (w: World) => void,
  width = 1440,
) {
  await page.clock.setFixedTime(MCP_NOW);
  const ops = await mockOps(page);
  ops.on.shell = () => ({
    status: 200,
    body: { data: shellOf({ operator: { member_id: "0193c5a0-0000-7000-8000-000000015180", caps: ["distribute"] } }) },
  });
  const w: World = { plans: await mockPlans(page), mcp: await mockPlanMcp(page) };
  setup?.(w);
  await signInOps(page, local(baseURL), path, width);
  return w;
}
const sw = (page: Page, name: string) => page.getByRole("switch", { name, exact: true });
const btn = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
// 確かめの小窓は共通の Confirm（role="alertdialog"・チケットの使う部品）。本人確認の取り直し（StepUpDialog）は Dialog なので role="dialog" のまま
const dialog = (page: Page) =>
  page
    .getByRole("alertdialog")
    .filter({ has: page.getByRole("heading", { name: "Claude から使える物を変える", exact: true }) });
const bar = (page: Page) => page.locator(".k-pm-unsaved");
const toggle3 = async (page: Page) => {
  await sw(page, "無料で渡す").click();
  await sw(page, "無料で実行").click();
  await sw(page, "チームで実行").click();
};
const openConfirm = async (page: Page) => {
  await toggle3(page);
  await page.locator(".k-page-head").getByRole("button", { name: OPEN_CONFIRM, exact: true }).click();
  await expect(dialog(page)).toBeVisible();
};
const writes = (w: World) => countMcp(w.mcp, "POST ") + countMcp(w.mcp, "PUT ");

// ---- 見た目（モックと同じ） ----

test.describe("K-1518 保存", () => {
  test("K1518-UI-020 保存：403 STEP_UP_REQUIRED → 取り直し → 同じ体で 2 回目 → 小窓が閉じ、帯「保存しました。いまから効いています」・答えの値・帯なし・読み直さない。トグルを押すと保存した帯は消える", async ({
    page,
    baseURL,
  }) => {
    let n = 0;
    const w = await open(page, baseURL, MCP_PATH, (x) => {
      x.mcp.on.save = () => (++n === 1 ? { status: 403, body: STEP_UP_A } : { status: 200, body: SAVED_A });
    });
    await openConfirm(page);
    await dialog(page)
      .getByLabel(/^理由\*?$/)
      .fill(REASON);
    await btn(page, SAVE_LABEL).click();
    await page
      .getByRole("dialog")
      .filter({ hasText: "本人か確かめます" })
      .getByRole("button", { name: "パスキーで確かめる", exact: true })
      .click();
    const body = { closed: { free: ["handover", "run"], team: ["run"] }, version: 3, reason: REASON };
    await expect.poll(() => w.mcp.bodies.save).toEqual([body, body]);
    await expect(dialog(page)).toHaveCount(0);
    await expect(page.locator(".k-band")).toContainText("保存しました。いまから効いています");
    await expect(page.locator(".k-band")).toContainText(
      "3 つを「できない」にしました。使っていた 8 か所の管理者に知らせました ・ 記録に残しました",
    );
    await expect(sw(page, "チームで実行")).toHaveAttribute("aria-checked", "false");
    await expect(page.locator(".k-pm-cell[data-changed]:visible")).toHaveCount(0);
    await expect(bar(page)).toHaveCount(0);
    await expect.poll(() => countMcp(w.mcp, "GET /api/v1/ops/mcp_plan_caps")).toBe(1);
    await expect.poll(() => countMcp(w.mcp, "POST /api/v1/auth/step-up")).toBeGreaterThanOrEqual(1);
    await sw(page, "無料で見る").click();
    await expect(page.locator(".k-band")).toHaveCount(0);
  });

  test("K1518-UI-021 取り直しをやめる：保存は 1 回だけ・確かめの小窓は開いたまま・帯は出ない", async ({
    page,
    baseURL,
  }) => {
    const w = await open(
      page,
      baseURL,
      MCP_PATH,
      (x) => void (x.mcp.on.save = () => ({ status: 403, body: STEP_UP_A })),
    );
    await openConfirm(page);
    await dialog(page)
      .getByLabel(/^理由\*?$/)
      .fill(REASON);
    await btn(page, SAVE_LABEL).click();
    const stepUp = page.getByRole("dialog").filter({ hasText: "Claude から使える物を変える前に、本人か確かめます" });
    await expect(stepUp).toBeVisible();
    await stepUp.getByRole("button", { name: "やめる", exact: true }).click();
    await expect(dialog(page)).toBeVisible();
    await expect.poll(() => countMcp(w.mcp, "PUT ")).toBe(1);
    await expect(page.locator(".k-band")).toHaveCount(0);
  });

  test("K1518-UI-022 ほかの人が先に変えた（409 E-OPS-027）：小窓が閉じ、知らせ「ほかの運営の人（佐野）が 10:08 に先に変えました。…」・変えた 3 つは残る。元に戻すで読み直して新しい値", async ({
    page,
    baseURL,
  }) => {
    const w = await open(
      page,
      baseURL,
      MCP_PATH,
      (x) => void (x.mcp.on.save = () => ({ status: 409, body: CONFLICT_A })),
    );
    await openConfirm(page);
    await dialog(page)
      .getByLabel(/^理由\*?$/)
      .fill(REASON);
    await btn(page, SAVE_LABEL).click();
    await expect(dialog(page)).toHaveCount(0);
    await expect(page.locator(".k-callout")).toContainText(
      "ほかの運営の人（佐野）が 10:08 に先に変えました。読み直すと、あなたの変えは消えます。読み直してから、もう一度変えてください",
    );
    await expect(page.locator(".k-pm-cell[data-changed]:visible")).toHaveCount(3);
    w.mcp.on.caps = () => ({ status: 200, body: { data: CAPS_LATEST } });
    await bar(page).getByRole("button", { name: "元に戻す", exact: true }).click();
    await expect.poll(() => countMcp(w.mcp, "GET /api/v1/ops/mcp_plan_caps")).toBe(2);
    await expect(sw(page, "チームで知識")).toHaveAttribute("aria-checked", "false");
    await expect(sw(page, "チームで実行")).toHaveAttribute("aria-checked", "true");
    await expect(page.locator(".k-callout")).toHaveCount(0);
    await expect(bar(page)).toHaveCount(0);
  });

  test("K1518-UI-023 保存が 503・網が切れる：小窓は開いたまま中に「保存できませんでした」・変えた 3 つは残る・帯は出ない", async ({
    page,
    baseURL,
  }) => {
    const w = await open(
      page,
      baseURL,
      MCP_PATH,
      (x) => void (x.mcp.on.save = () => ({ status: 503, body: { code: "E-PAGE-003" } })),
    );
    await openConfirm(page);
    await dialog(page)
      .getByLabel(/^理由\*?$/)
      .fill(REASON);
    await btn(page, SAVE_LABEL).click();
    await expect(dialog(page).locator('[role="alert"]')).toContainText(
      "保存できませんでした。何も変わっていません。もう一度押してください",
    );
    w.mcp.on.save = () => "abort";
    await btn(page, SAVE_LABEL).click();
    await expect.poll(() => countMcp(w.mcp, "PUT ")).toBe(2);
    await expect(dialog(page).locator('[role="alert"]')).toContainText("保存できませんでした");
    await expect(page.locator(".k-pm-cell[data-changed]:visible")).toHaveCount(3);
    await expect(page.locator(".k-band")).toHaveCount(0);
  });

  test("K1518-UI-024 影響が読めない（503）：小窓は開かず「影響を読み込めませんでした」・保存の口は呼ばない", async ({
    page,
    baseURL,
  }) => {
    const w = await open(
      page,
      baseURL,
      MCP_PATH,
      (x) => void (x.mcp.on.impact = () => ({ status: 503, body: { code: "E-PAGE-003" } })),
    );
    await toggle3(page);
    await page.locator(".k-page-head").getByRole("button", { name: OPEN_CONFIRM, exact: true }).click();
    await expect(page.locator(".k-callout")).toContainText("影響を読み込めませんでした");
    await expect(dialog(page)).toHaveCount(0);
    expect(countMcp(w.mcp, "PUT ")).toBe(0);
  });

  test("K1518-UI-029 2 回押し：保存を続けて 2 回押しても保存の口は 1 回（止めを外して答えが出た後に数える）・止めている間はトグルと保存と帯のボタンが押せない（保存しています）", async ({
    page,
    baseURL,
  }) => {
    let go: () => void = () => undefined;
    const gate = new Promise<void>((r) => {
      go = () => r();
    });
    const w = await open(page, baseURL, MCP_PATH, (x) => {
      x.mcp.on.save = async () => {
        await gate;
        return { status: 200, body: SAVED_A };
      };
    });
    await openConfirm(page);
    await dialog(page)
      .getByLabel(/^理由\*?$/)
      .fill(REASON);
    await btn(page, SAVE_LABEL).dblclick();
    await expect(btn(page, "保存しています…")).toBeVisible();
    const locked = page.locator('.k-pm-cell [role="switch"]').first();
    await expect(locked).toHaveAttribute("aria-disabled", "true");
    await expect(locked).toHaveAttribute("aria-label", /（保存しています）$/);
    await expect(
      page.locator(".k-page-head").getByRole("button", { name: OPEN_CONFIRM, exact: true, includeHidden: true }),
    ).toHaveAttribute("aria-disabled", "true");
    await expect(bar(page).getByRole("button", { name: "元に戻す", exact: true, includeHidden: true })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    await expect(
      bar(page).getByRole("button", { name: OPEN_CONFIRM, exact: true, includeHidden: true }),
    ).toHaveAttribute("aria-disabled", "true");
    go();
    await expect(page.locator(".k-band")).toContainText("保存しました。いまから効いています");
    await expect.poll(() => countMcp(w.mcp, "PUT ")).toBe(1);
    await expect.poll(() => w.mcp.bodies.save?.length).toBe(1);
  });

  test("K1518-UI-036 影響の口が 403 なら小窓は開かず読み直して見るだけ・401 なら運営のログインへ", async ({
    page,
    baseURL,
  }) => {
    const w = await open(
      page,
      baseURL,
      MCP_PATH,
      (x) => void (x.mcp.on.impact = () => ({ status: 403, body: { code: "FORBIDDEN" } })),
    );
    await toggle3(page);
    w.mcp.on.caps = () => ({ status: 200, body: { data: { ...CAPS_A, can_edit: false } } });
    await page.locator(".k-page-head").getByRole("button", { name: OPEN_CONFIRM, exact: true }).click();
    await expect.poll(() => countMcp(w.mcp, "GET /api/v1/ops/mcp_plan_caps")).toBe(2);
    await expect(page.getByText("見るだけです", { exact: true })).toBeVisible();
    await expect(dialog(page)).toHaveCount(0);
    const p2 = await page.context().newPage();
    await open(
      p2,
      baseURL,
      MCP_PATH,
      (x) => void (x.mcp.on.impact = () => ({ status: 401, body: { code: "UNAUTHORIZED" } })),
    );
    await toggle3(p2);
    await p2.locator(".k-page-head").getByRole("button", { name: OPEN_CONFIRM, exact: true }).click();
    await expectArrived(p2, /\/ops\/login\?next=%2Fops%2Fskills%2Fplans%2Fmcp$/);
  });

  test("K1518-UI-037 保存が 401 なら運営のログインへ", async ({ page, baseURL }) => {
    await open(
      page,
      baseURL,
      MCP_PATH,
      (x) => void (x.mcp.on.save = () => ({ status: 401, body: { code: "UNAUTHORIZED" } })),
    );
    await openConfirm(page);
    await dialog(page)
      .getByLabel(/^理由\*?$/)
      .fill(REASON);
    await btn(page, SAVE_LABEL).click();
    await expectArrived(page, /\/ops\/login\?next=%2Fops%2Fskills%2Fplans%2Fmcp$/);
  });

  test("K1518-UI-038 「確かめて保存する…」の 2 回押し：影響の口は 1 回（止めを外して小窓が出た後に数える）", async ({
    page,
    baseURL,
  }) => {
    let go: () => void = () => undefined;
    const gate = new Promise<void>((r) => {
      go = () => r();
    });
    const w = await open(page, baseURL, MCP_PATH, (x) => {
      x.mcp.on.impact = async () => {
        await gate;
        return { status: 200, body: { data: IMPACT_A } };
      };
    });
    await toggle3(page);
    await page.locator(".k-page-head").getByRole("button", { name: OPEN_CONFIRM, exact: true }).dblclick();
    go();
    await expect(dialog(page)).toBeVisible();
    await expect.poll(() => countMcp(w.mcp, "POST /api/v1/ops/mcp_plan_caps/impact")).toBe(1);
  });

  test("K1518-UI-031 開けるだけ：変わること「チーム ・ 実行 できない → できる」・数は 0・表の代わりに「閉じる道具をこの 30 日に使った会社はありません」・知らせる会社なし・保存の体の closed は空", async ({
    page,
    baseURL,
  }) => {
    const w = await open(page, baseURL, MCP_PATH, (x) => {
      x.mcp.on.caps = () => ({ status: 200, body: { data: capsOf({ plans: plansOf({ team: ["run"] }) }) } });
      x.mcp.on.impact = () => ({ status: 200, body: { data: IMPACT_OPEN } });
      x.mcp.on.save = () => ({
        status: 200,
        body: { data: capsOf({ version: 4 }), meta: { notified_places: 0, notified_people: 0 } },
      });
    });
    await sw(page, "チームで実行").click();
    await page.locator(".k-page-head").getByRole("button", { name: OPEN_CONFIRM, exact: true }).click();
    const d = dialog(page);
    await expect(d.locator(".k-op-card").first()).toContainText("チーム ・ 実行");
    await expect(d.locator(".k-op-card").first()).toContainText("できない → できる");
    await expect(d).toContainText("閉じる道具をこの 30 日に使った会社はありません");
    await expect(d).toContainText("知らせる会社はありません");
    await expect(d.locator(".k-f12-rt")).toHaveCount(0);
    await d.getByLabel(/^理由\*?$/).fill("戻す");
    await btn(page, SAVE_LABEL).click();
    await expect.poll(() => w.mcp.bodies.save).toEqual([{ closed: {}, version: 3, reason: "戻す" }]);
    await expect(page.locator(".k-band")).toContainText("1 つを「できる」にしました。記録に残しました");
  });
});

// ---- 読めない・見るだけ・守り ----

test.describe("K-1518 読めない・見るだけ・守り", () => {
  test("K1518-UI-025 読めない（503）：E-PAGE-007 の頁・「もう一度」で読み直して表が出る（読む口 2 回）", async ({
    page,
    baseURL,
  }) => {
    let n = 0;
    const w = await open(page, baseURL, MCP_PATH, (x) => {
      x.mcp.on.caps = () =>
        ++n === 1 ? { status: 503, body: { code: "E-PAGE-003" } } : { status: 200, body: { data: CAPS_A } };
    });
    await expect(page.locator(".k-state")).toBeVisible();
    await page.locator(".k-state").getByRole("button", { name: "もう一度", exact: true }).click();
    await expect(page.locator(".k-f12-rt")).toBeVisible();
    await expect.poll(() => countMcp(w.mcp, "GET /api/v1/ops/mcp_plan_caps")).toBe(2);
  });

  test("K1518-UI-026 見えない（403）は「この権限では見えない」・表が無い。入り直し（401）は運営のログインへ", async ({
    page,
    baseURL,
  }) => {
    await open(
      page,
      baseURL,
      MCP_PATH,
      (x) => void (x.mcp.on.caps = () => ({ status: 403, body: { code: "FORBIDDEN" } })),
    );
    await expect(page.locator(".k-page-head")).toContainText("この権限では見えない");
    await expect(page.locator(".k-f12-rt")).toHaveCount(0);
    const page2 = await page.context().newPage();
    await open(
      page2,
      baseURL,
      MCP_PATH,
      (x) => void (x.mcp.on.caps = () => ({ status: 401, body: { code: "UNAUTHORIZED" } })),
    );
    await expectArrived(page2, /\/ops\/login\?next=%2Fops%2Fskills%2Fplans%2Fmcp$/);
  });

  test("K1518-UI-027 見るだけ（can_edit が偽）：帯「見るだけです」・トグルは押しても変わらず訳つき・保存は押せない訳つき・書く口 0", async ({
    page,
    baseURL,
  }) => {
    const w = await open(
      page,
      baseURL,
      MCP_PATH,
      (x) => void (x.mcp.on.caps = () => ({ status: 200, body: { data: { ...CAPS_A, can_edit: false } } })),
    );
    await expect(page.getByText("見るだけです", { exact: true })).toBeVisible();
    const s = page.getByRole("switch", {
      name: "チームで実行（「配るもの」ができる運営の人だけが変えられます）",
      exact: true,
    });
    await expect(s).toHaveAttribute("aria-disabled", "true");
    await s.click({ force: true });
    await expect(s).toHaveAttribute("aria-checked", "true");
    await expect(bar(page)).toHaveCount(0);
    await expect(page.locator(".k-page-head").getByRole("button", { name: OPEN_CONFIRM, exact: true })).toHaveAttribute(
      "title",
      "「配るもの」ができる運営の人だけが変えられます",
    );
    expect(writes(w)).toBe(0);
  });

  test("K1518-UI-039 知らせは 1 つだけ・強い順：見るだけ × どの会社もつないでいない は「見るだけです」だけ", async ({
    page,
    baseURL,
  }) => {
    await open(page, baseURL, MCP_PATH, (x) => {
      x.mcp.on.caps = () => ({
        status: 200,
        body: { data: capsOf({ plans: plansOf({}, [0, 0, 0]), can_edit: false }) },
      });
    });
    await expect(page.getByText("見るだけです", { exact: true })).toBeVisible();
    await expect(page.getByText("まだどの会社も Claude につないでいません", { exact: true })).toHaveCount(0);
  });

  test("K1518-UI-028 保存が 403（取り直しでない）：小窓が閉じ、読み直して見るだけの形", async ({ page, baseURL }) => {
    const w = await open(
      page,
      baseURL,
      MCP_PATH,
      (x) => void (x.mcp.on.save = () => ({ status: 403, body: { code: "FORBIDDEN" } })),
    );
    await openConfirm(page);
    await dialog(page)
      .getByLabel(/^理由\*?$/)
      .fill(REASON);
    w.mcp.on.caps = () => ({ status: 200, body: { data: { ...CAPS_A, can_edit: false } } });
    await btn(page, SAVE_LABEL).click();
    await expect(dialog(page)).toHaveCount(0);
    await expect.poll(() => countMcp(w.mcp, "GET /api/v1/ops/mcp_plan_caps")).toBe(2);
    await expect(page.getByText("見るだけです", { exact: true })).toBeVisible();
  });

  test("K1518-UI-030 書きかけで離れる：変えたまま配るものの「ひな形」・札「いまのプラン」を押すと共通の確かめ・戻ると帯のまま。保存した後は聞かずに移る", async ({
    page,
    baseURL,
  }) => {
    await open(page, baseURL);
    await sw(page, "チームで実行").click();
    await page
      .getByRole("navigation", { name: "配るものの中", exact: true })
      .getByRole("link", { name: /ひな形/ })
      .click();
    const leave = page.getByRole("alertdialog").filter({ hasText: "この頁から移りますか" });
    await expect(leave).toBeVisible();
    await leave.getByRole("button", { name: "戻って書き続ける", exact: true }).click();
    await expectArrived(page, /\/ops\/skills\/plans\/mcp$/);
    await expect(bar(page)).toContainText("変えたところ 1 つ");
    await page
      .getByRole("group", { name: "プランの見方", exact: true })
      .getByRole("button", { name: "いまのプラン", exact: true })
      .click();
    await expect(leave).toBeVisible();
    await leave.getByRole("button", { name: "戻って書き続ける", exact: true }).click();
    await expectArrived(page, /\/ops\/skills\/plans\/mcp$/);
    await page.locator(".k-page-head").getByRole("button", { name: OPEN_CONFIRM, exact: true }).click();
    await dialog(page)
      .getByLabel(/^理由\*?$/)
      .fill(REASON);
    await btn(page, SAVE_LABEL).click();
    await expect(page.locator(".k-band")).toContainText("保存しました");
    await page
      .getByRole("navigation", { name: "配るものの中", exact: true })
      .getByRole("link", { name: /ひな形/ })
      .click();
    await expectArrived(page, /\/ops\/skills\/templates$/);
  });

  test("K1518-UI-034 字の守り：会社の名前・理由・人の名前の HTML は字のまま・スクリプトが動かない・出してはいけない字が無い", async ({
    page,
    baseURL,
  }) => {
    const evil = '<img src=x onerror="window.__k1518=1">';
    await open(page, baseURL, MCP_PATH, (x) => {
      x.mcp.on.impact = () => ({
        status: 200,
        body: { data: { ...IMPACT_A, rows: [{ ...IMPACT_A.rows[0], name: evil }, ...IMPACT_A.rows.slice(1)] } },
      });
    });
    await openConfirm(page);
    await expect(dialog(page)).toContainText(evil);
    await page.keyboard.press("Escape");
    expect(await page.evaluate(() => (window as unknown as { __k1518?: number }).__k1518)).toBeUndefined();
    expect(strip(await page.locator("main").innerText())).not.toMatch(FORBIDDEN);
    const p2 = await page.context().newPage();
    await open(p2, baseURL, HISTORY, (x) => {
      x.mcp.on.caps = () => ({
        status: 200,
        body: { data: { ...CAPS_SAVED, history: [{ ...MCP_HISTORY_A, reason: evil, actor_name: `${evil} 太郎` }] } },
      });
    });
    await expect(p2.locator(".k-op-feed")).toContainText(`理由：${evil}`);
    expect(await p2.evaluate(() => (window as unknown as { __k1518?: number }).__k1518)).toBeUndefined();
  });

  test("K1518-UI-035 幅：320・375・768・1024・1440 で頁と確かめの小窓の横のはみ出しが 0 以下", async ({
    context,
    baseURL,
  }) => {
    for (const width of [320, 375, 768, 1024, 1440]) {
      const p = await context.newPage();
      await p.setViewportSize({ width, height: 900 });
      await open(p, baseURL, MCP_PATH, undefined, width);
      expect(await overflowX(p), `頁 ${width}`).toBeLessThanOrEqual(0);
      await openConfirm(p);
      expect(await overflowX(p), `小窓 ${width}`).toBeLessThanOrEqual(0);
      await p.close();
    }
  });
});

// ---- 記録 ----
