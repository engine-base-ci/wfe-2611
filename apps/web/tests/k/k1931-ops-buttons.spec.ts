// K-1931「運営の押せないボタンのうち、今ある口で作れる物を押せる形にする（DEV-18）」の画面の試験（実 Chrome）。
//   的：1 社の画面のプランと請求（［入金を記録］［代わりにプランを変える］）・問い合わせの［中を見る］の行き先・配るもの › 操作の［版を見る］。
//   ［入金を記録］は請求の画面でその請求書の入金の小窓を開いた形へ移る（/ops/billing?month=…&pay=…）。請求の画面の側は k984 の道具で見る。
//   ［代わりにプランを変える］は小窓（変える先・頼まれた問い合わせ）→ changeOpsWorkspacePlan（POST /api/v1/ops/workspaces/:id/plan）。
//   ［中を見る］（問い合わせ）は 1 社の画面で、その問い合わせを理由に選んだ小窓を開く（/ops/tenants/:id?peek=<問い合わせの id>）。
//   口は網の手前で差し替える（ops-mock.ts・ops-ws-mock.ts）。行 ID は 11_tickets/K-1931.md の表と 1 対 1。
import { expect, test, type Page } from "@playwright/test";
import { local, mockOps, shellOf, signInOps } from "./ops-mock";
import { count, mockWs, type WsMock } from "./ops-ws-mock";
import { WS_ID, WS_INQUIRIES, wsBillingOf } from "./ops-ws-answers";
import { BILLS_A, mockBills, NOW } from "./ops-bills-mock";
import { expectDisabled } from "../_lib/hydrated";

const PATH = `/ops/tenants/${WS_ID}`;
const CAPS = ["inquiry", "money", "peek", "stop", "notice"];
const OPEN_INQUIRY = WS_INQUIRIES.find((q) => q.state !== "done")!;
const dialog = (page: Page, title: string) =>
  page.getByRole("dialog").filter({ has: page.getByRole("heading", { name: title, exact: true }) });
const btn = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
async function choose(page: Page, label: string, option: string): Promise<void> {
  await page.getByRole("dialog").getByRole("combobox", { name: label, exact: true }).click();
  await page.getByRole("option", { name: option, exact: true }).click();
}

async function open(page: Page, baseURL: string | undefined, path = `${PATH}?tab=billing`, caps: string[] = CAPS) {
  const ops = await mockOps(page);
  ops.on.shell = () => ({ status: 200, body: { data: shellOf({ operator: { member_id: "op", caps } }) } });
  const ws = await mockWs(page);
  await page.route(/\/api\/v1\/(me\/security|auth\/step-up)$/, async (route, req) => {
    const p = new URL(req.url()).pathname;
    ws.calls.push(`${req.method()} ${p}`);
    await route.fulfill({
      status: p.endsWith("/me/security") ? 403 : 201,
      contentType: "application/json",
      body: JSON.stringify(
        p.endsWith("/me/security")
          ? { error: "forbidden", code: "FORBIDDEN" }
          : { data: { step_up_at: new Date().toISOString() } },
      ),
    });
  });
  await signInOps(page, local(baseURL), path);
  await expect(page.locator(".k-page-head h1")).toHaveText("合同会社ミナト企画");
  return ws;
}
const planCalls = (m: WsMock) => count(m, `POST /api/v1/ops/workspaces/${WS_ID}/plan`);

test.describe("K-1931 入金を記録（1 社の画面）", () => {
  test("K1931-UI-001 プランと請求のお支払い待ちの行：［入金を記録］は請求の画面への行き先（/ops/billing?month=2026-10&pay=<請求書の id>）で、押せない形でない。払われた行には無い（入金の日が出る）", async ({
    page,
    baseURL,
  }) => {
    await open(page, baseURL);
    const unpaid = wsBillingOf().invoices[0]!;
    const links = page.getByRole("link", { name: "入金を記録", exact: true });
    await expect(links).toHaveCount(1);
    await expect(links.first()).toHaveAttribute("href", `/ops/billing?month=2026-10&pay=${unpaid.id}`);
    await expect(page.locator('#k-main [title="まだ使えません"]')).toHaveCount(0);
  });
});

test.describe("K-1931 入金を記録（請求の画面の側）", () => {
  const MINATO = BILLS_A[2]!; // 合同会社ミナト企画 ・ 10 月分 ・ お支払い待ち
  const PAID = BILLS_A[3]!; // 払われた行（記録できない）
  async function openBills(page: Page, baseURL: string | undefined, q: string) {
    await page.clock.setFixedTime(NOW);
    const ops = await mockOps(page);
    ops.on.shell = () => ({ status: 200, body: { data: shellOf({ operator: { member_id: "op", caps: ["money"] } }) } });
    const m = await mockBills(page);
    await signInOps(page, local(baseURL), `/ops/billing${q}`);
    await expect(page.locator(".k-page-head h1")).toHaveText("請求");
    // 小窓が開いている間、後ろの表は読み上げから外れる（role で探すと当たらない）ので、外れた行も数える
    await expect(
      page.getByRole("row", { includeHidden: true }).filter({ hasText: MINATO.workspace.name }),
    ).toBeVisible();
    return m;
  }

  test("K1931-UI-002 /ops/billing?month=2026-10&pay=<請求書の id> を開く：その請求書の小窓「入金を記録」が 1 回開く（合同会社ミナト企画 ・ 10 月分）。やめた後は開き直さない。入金の口は呼ばない", async ({
    page,
    baseURL,
  }) => {
    const m = await openBills(page, baseURL, `?month=2026-10&pay=${MINATO.id}`);
    const d = dialog(page, "入金を記録");
    await expect(d).toBeVisible();
    await expect(d).toContainText("合同会社ミナト企画 ・ 10 月分");
    await d.getByRole("button", { name: "やめる", exact: true }).click();
    await expect(d).toHaveCount(0);
    expect(m.bodies.pay ?? []).toEqual([]);
  });

  test("K1931-UI-003 pay が一覧に無い id：小窓は開かない", async ({ page, baseURL }) => {
    await openBills(page, baseURL, "?month=2026-10&pay=0193c5a0-0000-7000-8000-00000000dead");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });

  test("K1931-UI-004 pay が記録できない行（払われた）の id：小窓は開かない", async ({ page, baseURL }) => {
    await openBills(page, baseURL, `?month=2026-10&pay=${PAID.id}`);
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });
});

test.describe("K-1931 代わりにプランを変える", () => {
  test("K1931-UI-010 「お金」の人：［代わりにプランを変える］を押すと小窓。変える先に 無料・チーム・ビジネス、頼まれた問い合わせに済みでない問い合わせだけ。変える先を選ぶまで［プランを変える］は押せず、選ぶと押せる", async ({
    page,
    baseURL,
  }) => {
    await open(page, baseURL);
    await btn(page, "代わりにプランを変える").click();
    const d = dialog(page, "代わりにプランを変える");
    await expect(d).toBeVisible();
    await expect(d.getByText("いまのプラン：チーム")).toBeVisible();
    await expectDisabled(d.getByRole("button", { name: "プランを変える", exact: true }));
    await d.getByRole("combobox", { name: "変える先", exact: true }).click();
    await expect(page.getByRole("option")).toHaveText(["無料", "チーム", "ビジネス"]);
    await page.getByRole("option", { name: "ビジネス", exact: true }).click();
    await d.getByRole("combobox", { name: "頼まれた問い合わせ", exact: true }).click();
    await expect(page.getByRole("option")).toHaveCount(WS_INQUIRIES.filter((q) => q.state !== "done").length);
    await page.getByRole("option").first().click();
    await expect(d.getByRole("button", { name: "プランを変える", exact: true })).toBeEnabled();
  });

  test("K1931-UI-011 ビジネスを選んで［プランを変える］：口を 1 回（plan_key=business・inquiry_id=選んだ問い合わせ）。小窓が閉じ「プランを変えました」が出て、1 社と請求のタブを読み直す", async ({
    page,
    baseURL,
  }) => {
    const m = await open(page, baseURL);
    m.on.plan = () => ({ status: 201, body: { data: { plan_key: "business" } } });
    await btn(page, "代わりにプランを変える").click();
    await choose(page, "変える先", "ビジネス");
    const before = count(m, `GET /api/v1/ops/workspaces/${WS_ID}/billing`);
    await dialog(page, "代わりにプランを変える").getByRole("button", { name: "プランを変える", exact: true }).click();
    await expect(dialog(page, "代わりにプランを変える")).toHaveCount(0);
    await expect(page.getByText("プランを変えました", { exact: true })).toBeVisible();
    await expect.poll(() => planCalls(m)).toBe(1);
    await expect.poll(() => m.bodies.plan).toEqual([{ plan_key: "business", inquiry_id: OPEN_INQUIRY.id }]);
    await expect.poll(() => count(m, `GET /api/v1/ops/workspaces/${WS_ID}/billing`)).toBeGreaterThan(before);
  });

  test("K1931-UI-012 本人確認の取り直し：403 STEP_UP_REQUIRED なら取り直しの小窓。確かめた後、同じ体でもう 1 回だけ送る", async ({
    page,
    baseURL,
  }) => {
    const m = await open(page, baseURL);
    m.on.plan = () =>
      planCalls(m) === 1
        ? { status: 403, body: { error: "forbidden", code: "STEP_UP_REQUIRED" } }
        : { status: 201, body: { data: { plan_key: "business" } } };
    await btn(page, "代わりにプランを変える").click();
    await choose(page, "変える先", "ビジネス");
    await dialog(page, "代わりにプランを変える").getByRole("button", { name: "プランを変える", exact: true }).click();
    await page.getByRole("button", { name: "パスキーで確かめる", exact: true }).click();
    await expect(page.getByText("プランを変えました", { exact: true })).toBeVisible();
    await expect.poll(() => planCalls(m)).toBe(2);
    await expect.poll(() => m.bodies.plan?.[1]).toEqual(m.bodies.plan?.[0]);
  });

  test("K1931-UI-013 同じプランを選んだ（409 E-PLAN-001）：小窓は開いたまま、口の字が赤い箱で出る。口は 1 回", async ({
    page,
    baseURL,
  }) => {
    const m = await open(page, baseURL);
    m.on.plan = () => ({ status: 409, body: { error: "conflict", code: "E-PLAN-001" } });
    await btn(page, "代わりにプランを変える").click();
    await choose(page, "変える先", "チーム");
    const d = dialog(page, "代わりにプランを変える");
    await d.getByRole("button", { name: "プランを変える", exact: true }).click();
    // 本人確認の知らせ（info）に加えて、口が断った字の赤い箱が 1 つ
    await expect(d.locator(".k-callout")).toHaveCount(2);
    await expect(d).toBeVisible();
    await expect.poll(() => planCalls(m)).toBe(1);
  });

  test("K1931-UI-014 済みでない問い合わせが無い会社：小窓に「管理者に頼まれた問い合わせがあるときだけ、代わりに変えられます」が出て［プランを変える］は押せない。口は呼ばない", async ({
    page,
    baseURL,
  }) => {
    const m = await open(page, baseURL);
    m.on.inquiries = () => ({ status: 200, body: { data: WS_INQUIRIES.filter((q) => q.state === "done") } });
    await btn(page, "代わりにプランを変える").click();
    const d = dialog(page, "代わりにプランを変える");
    await expect(d.getByText("代わりに変えられます", { exact: false })).toBeVisible();
    await expectDisabled(d.getByRole("button", { name: "プランを変える", exact: true }));
    await expect.poll(() => planCalls(m)).toBe(0);
  });
});

test.describe("K-1931 中を見る（問い合わせから）", () => {
  test("K1931-UI-020 /ops/tenants/:id?peek=<問い合わせの id> を開く：中を見る小窓が 1 回開き、理由にその問い合わせが選ばれている。やめた後は開き直さない", async ({
    page,
    baseURL,
  }) => {
    await open(page, baseURL, `${PATH}?peek=${OPEN_INQUIRY.id}`);
    const d = dialog(page, "中を見る");
    await expect(d).toBeVisible();
    await expect(d.getByRole("combobox", { name: "理由", exact: true })).toContainText(OPEN_INQUIRY.title);
    await d.getByRole("button", { name: "やめる", exact: true }).click();
    await expect(d).toHaveCount(0);
  });

  test("K1931-UI-021 「中を見る」ができない人が同じ道を開く：小窓は開かない", async ({ page, baseURL }) => {
    await open(page, baseURL, `${PATH}?peek=${OPEN_INQUIRY.id}`, ["inquiry"]);
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });
});

test.describe("K-1931 下絵", () => {
  test("K1931-UI-030 下絵：op-ws-plan は小窓「代わりにプランを変える」・oq-operation-version は小窓「「ブラウザで操作する」の版」・op-ws-billing の［入金を記録］と oq-inbox-thread の［中を見る］はリンク", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/dev/mock/f12-ops/op-ws-plan");
    await expect(dialog(page, "代わりにプランを変える")).toBeVisible();
    await page.goto("/dev/mock/f12-ops2/oq-operation-version");
    await expect(dialog(page, "「ブラウザで操作する」の版")).toBeVisible();
    await page.goto("/dev/mock/f12-ops/op-ws-billing");
    await expect(page.getByRole("link", { name: "入金を記録", exact: true }).first()).toBeVisible();
    await page.goto("/dev/mock/f12-ops2/oq-inbox-thread");
    await expect(page.getByRole("link", { name: "中を見る", exact: true })).toBeVisible();
  });
});
