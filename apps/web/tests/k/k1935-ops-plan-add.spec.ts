// K-1935「配るもの › プラン：［プランを足す］」の画面の試験（実 Chrome）。
//   的：プランの頁の［プランを足す］→ 小窓 → proposeOpsPlanAdd（POST /api/v1/ops/plans）→ 箱「新しいプランの案」→ 決める頁（足すプラン）。
//   口は網の手前で差し替える（ops-mock.ts → ops-plans-mock.ts の後ろに、足す口 1 つをこの試験が足す）。
//   今は ops-plans-mock.ts の NOW に止める。行 ID は 11_tickets/K-1935.md の表と 1 対 1。
import { expect, test, type Page } from "@playwright/test";
import { local, mockOps, shellOf, signInOps } from "./ops-mock";
import { count, ME, mockPlans, NOW, proposalOf, SANO, type PlansMock } from "./ops-plans-mock";
import { uid } from "./ops-answers";
import { expectArrived } from "../_lib/arrive";

const PATH = "/ops/skills/plans";
const ADD_ID = uid(0x9950);
const ONE = `${PATH}/proposals/${ADD_ID}`;
const ADD_BODY = {
  name: "スタート",
  price_monthly: 8000,
  member_limit: 5,
  trial_days: 14,
  base_plan_key: "team",
  reason: "小さな会社が入りやすくするため",
};
/** 新しいプランの案（佐野が出し、決める人を待っている） */
const addProposal = (o: Record<string, unknown> = {}) =>
  proposalOf({
    id: ADD_ID,
    plan_key: "p1a2b3c4d",
    plan_name: "スタート",
    from_version: null,
    to_version: 1,
    before: {},
    changes: {
      price_monthly: 8000,
      member_limit: 5,
      trial_days: 14,
      name: "スタート",
      base_plan_key: "team",
      base_plan_name: "チーム",
    },
    existing_policy: "keep",
    notice_days: null,
    new_from: null,
    reason: ADD_BODY.reason,
    created_at: "2026-11-09T00:40:00Z",
    submitted_at: "2026-11-09T00:40:00Z", // 日本の 11/09 09:40
    ...o,
  });

interface AddMock {
  bodies: unknown[];
  reply: () => { status: number; body: unknown };
}
async function open(
  page: Page,
  baseURL: string | undefined,
  path = PATH,
  setup: (m: PlansMock) => void = () => undefined,
): Promise<{ m: PlansMock; add: AddMock }> {
  await page.clock.setFixedTime(NOW);
  const ops = await mockOps(page);
  ops.on.shell = () => ({
    status: 200,
    body: {
      data: shellOf({ operator: { member_id: ME.member_id, caps: ["plan_propose", "plan_decide", "distribute"] } }),
    },
  });
  const m = await mockPlans(page);
  setup(m);
  const add: AddMock = { bodies: [], reply: () => ({ status: 201, body: { data: addProposal({ proposer: ME }) } }) };
  // 足す口（後に足した route が先に効く。GET /ops/plans は mockPlans に渡す）
  await page.route(/\/api\/v1\/ops\/plans$/, async (route, req) => {
    if (req.method() !== "POST") return route.fallback();
    add.bodies.push(req.postDataJSON() as unknown);
    const r = add.reply();
    await route.fulfill({ status: r.status, contentType: "application/json", body: JSON.stringify(r.body) });
  });
  await signInOps(page, local(baseURL), path);
  return { m, add };
}
const btn = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const dialog = (page: Page) =>
  page.getByRole("dialog").filter({ has: page.getByRole("heading", { name: "プランを足す", exact: true }) });
const field = (page: Page, name: string) => dialog(page).locator(`[name="${name}"]`);
async function fill(page: Page): Promise<void> {
  await field(page, "name").fill(ADD_BODY.name);
  await field(page, "price_monthly").fill(String(ADD_BODY.price_monthly));
  await field(page, "member_limit").fill(String(ADD_BODY.member_limit));
  await field(page, "trial_days").fill(String(ADD_BODY.trial_days));
  await dialog(page)
    .getByRole("combobox", { name: /^元にするプラン/ })
    .click();
  await page.getByRole("option", { name: "チーム", exact: true }).click();
  await field(page, "reason").fill(ADD_BODY.reason);
}

test.describe("K-1935 プランを足す", () => {
  test("K1935-UI-001 ［プランを足す］は押せる形（押せない形・「まだ使えません」が 0）で、押すと小窓「プランを足す」が開く。元にするプランは今あるプランの 1 つ目（無料）が入っている", async ({
    page,
    baseURL,
  }) => {
    await open(page, baseURL);
    const add = btn(page, "プランを足す");
    await expect(add).toBeEnabled();
    await expect(add).not.toHaveAttribute("aria-disabled", "true");
    // 頁の中身（main）を見る。上の帯の鈴は、問い合わせを持たない運営の人には押せない形のまま
    await expect(page.locator('#k-main [title="まだ使えません"]')).toHaveCount(0);
    await add.click();
    await expect(dialog(page)).toBeVisible();
    await expect(dialog(page).getByRole("combobox", { name: /^元にするプラン/ })).toContainText("無料");
    await expect(field(page, "trial_days")).toHaveValue("0");
    await btn(page, "やめる").click();
    await expect(dialog(page)).toHaveCount(0);
  });

  test("K1935-UI-002 空のまま［案として出す］：欄に誤りの字が出て、口は 1 回も呼ばない。小窓は開いたまま", async ({
    page,
    baseURL,
  }) => {
    const { add } = await open(page, baseURL);
    await btn(page, "プランを足す").click();
    await btn(page, "案として出す").click();
    await expect(dialog(page)).toContainText("名前を入れてください");
    await expect(dialog(page)).toContainText("0 〜 10,000,000 の整数で入れてください");
    await expect(dialog(page)).toContainText("1 〜 10,000 の整数で入れてください");
    await expect(dialog(page)).toContainText("理由を入れてください");
    expect(add.bodies).toEqual([]);
  });

  test("K1935-UI-003 入れて［案として出す］：POST /api/v1/ops/plans に 6 欄を送り（1 回）、小窓が閉じ、知らせが出て、案の一覧を読み直して箱「新しいプランの案」に名前・中身・［案を見る］（決める頁への行き先）が出る", async ({
    page,
    baseURL,
  }) => {
    const { m, add } = await open(page, baseURL);
    await expect(page.getByRole("heading", { name: "新しいプランの案", exact: true })).toHaveCount(0);
    await btn(page, "プランを足す").click();
    await fill(page);
    const before = count(m, "GET /api/v1/ops/plan_proposals");
    m.on.proposals = () => ({ status: 200, body: { data: [proposalOf(), addProposal({ proposer: ME })] } });
    await btn(page, "案として出す").click();
    await expect(dialog(page)).toHaveCount(0);
    await expect.poll(() => add.bodies).toEqual([ADD_BODY]);
    await expect(page.getByRole("status")).toContainText("新しいプランの案を出しました");
    await expect.poll(() => count(m, "GET /api/v1/ops/plan_proposals")).toBeGreaterThan(before);
    await expect(page.getByRole("heading", { name: "新しいプランの案", exact: true })).toBeVisible();
    await expect(
      page.getByText("¥8,000 ／月・税別 ・ 5 人まで ・ お試し 14 日 ・ 使えるものはチームと同じ"),
    ).toBeVisible();
    await expect(page.getByRole("link", { name: "スタート の案を見る", exact: true })).toHaveAttribute("href", ONE);
  });

  test("K1935-UI-004 同じ名前（409 E-OPS-019）：小窓は開いたまま「同じ名前のプランか、…案がもうあります。名前を変えてください」が出る。入れた値は残る", async ({
    page,
    baseURL,
  }) => {
    const { add } = await open(page, baseURL);
    add.reply = () => ({ status: 409, body: { error: "conflict", code: "E-OPS-019" } });
    await btn(page, "プランを足す").click();
    await fill(page);
    await btn(page, "案として出す").click();
    await expect(dialog(page)).toContainText(
      "同じ名前のプランか、決める人を待っている同じ名前の案がもうあります。名前を変えてください",
    );
    await expect(field(page, "name")).toHaveValue("スタート");
    await expect.poll(() => add.bodies).toHaveLength(1);
  });

  test("K1935-UI-005 印が無い（403）：小窓は開いたまま断りの字が出る（何も出なかった形にしない）", async ({
    page,
    baseURL,
  }) => {
    const { add } = await open(page, baseURL);
    add.reply = () => ({ status: 403, body: { error: "forbidden", code: "FORBIDDEN" } });
    await btn(page, "プランを足す").click();
    await fill(page);
    await btn(page, "案として出す").click();
    await expect(dialog(page).locator('[data-tone="danger"]')).not.toBeEmpty();
    await expect(dialog(page)).toBeVisible();
    await expect.poll(() => add.bodies).toHaveLength(1);
  });

  test("K1935-UI-006 決める頁（新しいプランの案）：見出し「新しいプラン「スタート」の案」、箱「足すプラン」に 名前・値段・人数・無料期間・使えるもの、「前 → 後」とお知らせの文の欄は出ない。［決める］は決める口に決まった字（新しいプランを出しました）を送り、プランの頁へ戻る", async ({
    page,
    baseURL,
  }) => {
    const { m } = await open(page, baseURL, ONE, (mock) => {
      mock.on.proposals = () => ({ status: 200, body: { data: [addProposal({ proposer: SANO })] } });
      mock.on.decide = () => ({
        status: 200,
        body: { data: addProposal({ proposer: SANO, state: "decided", can_decide: false, decider: ME }) },
      });
    });
    await expect(page.locator(".k-page-head h1")).toHaveText("新しいプラン「スタート」の案");
    await expect(page.getByRole("heading", { name: "足すプラン", exact: true })).toBeVisible();
    for (const t of ["¥8,000", "5 人まで", "14 日", "チームと同じ"])
      await expect(page.getByText(t, { exact: true })).toBeVisible();
    await expect(page.locator(".k-oq-from")).toHaveCount(0);
    await expect(page.getByRole("textbox")).toHaveCount(0);
    await expect(page.getByText("いまの顧客は居ないので、お知らせは出ない")).toBeVisible();
    await btn(page, "決める").click();
    await expect.poll(() => m.bodies.decide).toEqual([{ notice_body: "新しいプランを出しました" }]);
    await expectArrived(page, new RegExp(`${PATH}$`));
  });
});
