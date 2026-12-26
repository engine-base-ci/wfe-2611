// K-1936「足したプラン（K-1935）を、運営のほかの画面が受ける」の画面の試験（実 Chrome）。
//   的：1 社の画面の［代わりにプランを変える］の「変える先」が、今あるプラン（listOpsPlans・足したプランも）から作られる。
//   口は網の手前で差し替える（ops-mock.ts・ops-ws-mock.ts の後ろに、プランの一覧 1 つをこの試験が足す）。行 ID は 11_tickets/K-1936.md の表と 1 対 1。
import { expect, test, type Page } from "@playwright/test";
import { local, mockOps, shellOf, signInOps } from "./ops-mock";
import { mockWs } from "./ops-ws-mock";
import { WS_ID } from "./ops-ws-answers";

const PATH = `/ops/tenants/${WS_ID}?tab=billing`;
const ADDED = { plan_key: "p1a2b3c4d", name: "スタート" };
const PLANS = [{ plan_key: "free", name: "無料" }, ADDED, { plan_key: "team", name: "チーム" }];

async function open(page: Page, baseURL: string | undefined, plans: { status: number; body: unknown }) {
  const ops = await mockOps(page);
  ops.on.shell = () => ({
    status: 200,
    body: { data: shellOf({ operator: { member_id: "op", caps: ["inquiry", "money"] } }) },
  });
  await mockWs(page);
  const bodies: unknown[] = [];
  await page.route(/\/api\/v1\/ops\/plans$/, (route) =>
    route.fulfill({ status: plans.status, contentType: "application/json", body: JSON.stringify(plans.body) }),
  );
  await page.route(new RegExp(`/api/v1/ops/workspaces/${WS_ID}/plan$`), async (route, req) => {
    bodies.push(req.postDataJSON() as unknown);
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        data: {
          plan_key: ADDED.plan_key,
          effective_from: "2026-12-26",
          prorated_amount: 0,
          next_invoice_on: "2027-01-01",
        },
      }),
    });
  });
  await signInOps(page, local(baseURL), PATH);
  await expect(page.locator(".k-page-head h1")).toHaveText("合同会社ミナト企画");
  await page.getByRole("button", { name: "代わりにプランを変える", exact: true }).click();
  const d = page
    .getByRole("dialog")
    .filter({ has: page.getByRole("heading", { name: "代わりにプランを変える", exact: true }) });
  await expect(d).toBeVisible();
  return { d, bodies };
}

test.describe("K-1936 代わりにプランを変える：変える先は今あるプラン", () => {
  test("K1936-UI-001 変える先の選び肢は口の答えの並び（無料・スタート・チーム）。足したプランを選んで［プランを変える］：口に plan_key=足したプランの鍵 を 1 回送る", async ({
    page,
    baseURL,
  }) => {
    const { d, bodies } = await open(page, baseURL, { status: 200, body: { data: PLANS } });
    await d.getByRole("combobox", { name: "変える先", exact: true }).click();
    await expect(page.getByRole("option")).toHaveText(["無料", "スタート", "チーム"]);
    await page.getByRole("option", { name: "スタート", exact: true }).click();
    await d.getByRole("combobox", { name: "頼まれた問い合わせ", exact: true }).click();
    await page.getByRole("option").first().click();
    await d.getByRole("button", { name: "プランを変える", exact: true }).click();
    await expect.poll(() => bodies.length).toBe(1);
    await expect.poll(() => bodies[0]).toMatchObject({ plan_key: ADDED.plan_key });
  });

  test("K1936-UI-002 プランの一覧を読めない（503）：変える先は決まった 3 つ（無料・チーム・ビジネス）で、選べない形にならない", async ({
    page,
    baseURL,
  }) => {
    const { d } = await open(page, baseURL, { status: 503, body: { error: "unavailable", code: "E-PAGE-003" } });
    await d.getByRole("combobox", { name: "変える先", exact: true }).click();
    await expect(page.getByRole("option")).toHaveText(["無料", "チーム", "ビジネス"]);
  });
});
