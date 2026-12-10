// K-1518「運営の管理画面：プランごとに Claude から使える物（12 のまとまり）を変える（/ops/skills/plans/mcp）」の画面の試験（実 Chrome・実装より先に積む）。
//   正の絵：モック /dev/mock/f12-ops2 の oq-plan-mcp・oq-plan-mcp-*（13 状態・この葉が持ち主）。部品は features/F12/ops-plan-mcp（モックも同じ部品で描く）。
//   口は網の手前で差し替える（ops-mock.ts → ops-plans-mock.ts → ops-plan-mcp-mock.ts の順）。今は ops-plan-mcp-mock.ts の MCP_NOW に止める（page.clock）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。行 ID は 11_tickets/K-1518.md の表と 1 対 1
// 2026-12-08 PM14：700 行の決まりで切る段のうちに 2 つに分けた（k1518-plan-mcp-save.spec.ts と対）。試験の中身は動かしただけ・頭の準備は両方に写した。
import { existsSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { MATCH_WIDTHS, matchMock } from "./stage2-match";
import { ROOT, entries, read, strip } from "./f12-mock-kit";
import { local, mockOps, shellOf, signInOps } from "./ops-mock";
import { mockPlans, type PlansMock } from "./ops-plans-mock";
import {
  CAPS_A,
  CAPS_SAVED,
  CONFLICT_A,
  MCP_NOW,
  MCP_PATH,
  REASON,
  capsOf,
  countMcp,
  hold,
  mockPlanMcp,
  plansOf,
  type McpMock,
} from "./ops-plan-mcp-mock";
import type { FidelityPair } from "../../../../scripts/ci/fidelity_compare.mjs";
import { expectArrived } from "../_lib/arrive";
import { expectDisabled } from "../_lib/hydrated";

const BOX = ["width", "height", "x", "y", "background-color", "border-top-color", "border-top-left-radius"];
const TEXT = ["font-size", "font-weight", "color", "line-height", "texts"];
const pair = (role: string, sel: string, props: string[]): FidelityPair => ({
  name: role,
  role,
  canvas: sel,
  app: sel,
  props,
});
const PAIRS: FidelityPair[] = [
  pair("head", ".k-page-head", BOX),
  pair("h1", ".k-page-head h1", ["x", "y", ...TEXT]),
  pair("subnav", ".k-oq-subnav", BOX),
  pair("chips", ".k-op-chips", [...BOX, "texts"]),
  pair("table", ".k-f12-rt", BOX),
  pair("cell", ".k-pm-cell", BOX),
  pair("switch", ".k-switch-btn", BOX),
  pair("unsaved", ".k-pm-unsaved", [...BOX, "texts"]),
  pair("band", ".k-band", [...BOX, "texts"]),
  pair("callout", ".k-callout", [...BOX, "texts"]),
  pair("dialog", ".k-dialog", BOX),
  pair("dialog-title", ".k-dialog-title", TEXT),
  pair("card", ".k-op-card", [...BOX, "texts"]),
  pair("loading", ".k-page-loading-body", BOX),
  pair("state", ".k-state", [...BOX, "texts"]),
  pair("feed", ".k-op-feed", [...BOX, "texts"]),
];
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

// 帯 .k-pm-unsaved は下に貼り付く（sticky・bottom 0）。本番はトグルを押すので頁が動き、頁の上からの y は下絵（動かない）と比べられない。
//   狭い幅（頁が画面より長い 375・768）では y を比べず、帯の下の端が見えている画面の下の端にあること（差 ±2）を本番で見る
const STICKY_ROWS = new Set(["K1518-UI-004", "K1518-UI-005", "K1518-UI-008", "K1518-UI-010"]);
const expectStuckBottom = async (p: Page) => {
  if ((p.viewportSize()?.width ?? 1440) >= 1440) return;
  await expect(bar(p)).toBeVisible();
  await expect
    .poll(() => bar(p).evaluate((e) => Math.abs(window.innerHeight - e.getBoundingClientRect().bottom)))
    .toBeLessThanOrEqual(2);
};

type Drive = (page: Page, w: World) => Promise<void>;
const STATES: [string, string, string, ((w: World) => void) | undefined, Drive][] = [
  [
    "K1518-UI-001",
    "oq-plan-mcp",
    MCP_PATH,
    undefined,
    async (p) => void (await expect(p.locator(".k-f12-rt")).toBeVisible()),
  ],
  [
    "K1518-UI-002",
    "oq-plan-mcp-loading",
    MCP_PATH,
    (w) => void (w.mcp.on.caps = hold),
    async (p) => void (await expect(p.locator(".k-page-loading-body")).toBeVisible()),
  ],
  [
    "K1518-UI-003",
    "oq-plan-mcp-empty",
    MCP_PATH,
    (w) => void (w.mcp.on.caps = () => ({ status: 200, body: { data: capsOf({ plans: plansOf({}, [0, 0, 0]) }) } })),
    async (p) =>
      void (await expect(p.getByText("まだどの会社も Claude につないでいません", { exact: true })).toBeVisible()),
  ],
  [
    "K1518-UI-004",
    "oq-plan-mcp-toggled",
    MCP_PATH,
    undefined,
    async (p) => {
      await sw(p, "チームで実行").click();
      await expectStuckBottom(p);
    },
  ],
  [
    "K1518-UI-005",
    "oq-plan-mcp-dirty",
    MCP_PATH,
    undefined,
    async (p) => {
      await toggle3(p);
      await expectStuckBottom(p);
    },
  ],
  [
    "K1518-UI-006",
    "oq-plan-mcp-confirm",
    MCP_PATH,
    undefined,
    async (p) => {
      await openConfirm(p);
      await dialog(p)
        .getByLabel(/^理由\*?$/)
        .fill(REASON);
      await p.evaluate(() =>
        document.querySelectorAll(".k-dialog-body, .k-pm-confirm").forEach((e) => (e.scrollTop = 0)),
      );
    },
  ],
  ["K1518-UI-007", "oq-plan-mcp-noreason", MCP_PATH, undefined, openConfirm],
  [
    "K1518-UI-008",
    "oq-plan-mcp-saving",
    MCP_PATH,
    (w) => void (w.mcp.on.save = hold),
    async (p) => {
      await openConfirm(p);
      await dialog(p)
        .getByLabel(/^理由\*?$/)
        .fill(REASON);
      await p.evaluate(() =>
        document.querySelectorAll(".k-dialog-body, .k-pm-confirm").forEach((e) => (e.scrollTop = 0)),
      );
      await btn(p, SAVE_LABEL).click();
      await expect(btn(p, "保存しています…")).toBeVisible();
    },
  ],
  [
    "K1518-UI-009",
    "oq-plan-mcp-saved",
    MCP_PATH,
    undefined,
    async (p) => {
      await openConfirm(p);
      await dialog(p)
        .getByLabel(/^理由\*?$/)
        .fill(REASON);
      await btn(p, SAVE_LABEL).click();
      await expect(p.locator(".k-band")).toContainText("保存しました。いまから効いています");
    },
  ],
  [
    "K1518-UI-010",
    "oq-plan-mcp-conflict",
    MCP_PATH,
    (w) => void (w.mcp.on.save = () => ({ status: 409, body: CONFLICT_A })),
    async (p) => {
      await openConfirm(p);
      await dialog(p)
        .getByLabel(/^理由\*?$/)
        .fill(REASON);
      await btn(p, SAVE_LABEL).click();
      await expect(p.locator(".k-callout")).toContainText("保存できませんでした");
    },
  ],
  [
    "K1518-UI-011",
    "oq-plan-mcp-error",
    MCP_PATH,
    (w) => void (w.mcp.on.caps = () => ({ status: 503, body: { error: "unavailable", code: "E-PAGE-003" } })),
    async (p) => void (await expect(p.locator(".k-state")).toBeVisible()),
  ],
  [
    "K1518-UI-012",
    "oq-plan-mcp-readonly",
    MCP_PATH,
    (w) => void (w.mcp.on.caps = () => ({ status: 200, body: { data: { ...CAPS_SAVED, can_edit: false } } })),
    async (p) => void (await expect(p.getByText("見るだけです", { exact: true })).toBeVisible()),
  ],
  [
    "K1518-UI-013",
    "oq-plan-mcp-log",
    HISTORY,
    (w) => void (w.mcp.on.caps = () => ({ status: 200, body: { data: CAPS_SAVED } })),
    async (p) => void (await expect(p.locator(".k-op-feed li")).toHaveCount(6)),
  ],
];

test.describe("K-1518 見た目", () => {
  for (const [row, id, path, setup, drive] of STATES)
    for (const w of MATCH_WIDTHS)
      test(`${row} ${id} とモックが同じ（幅 ${w}）`, async ({ browser, baseURL }) => {
        const { bad } = await matchMock(
          browser,
          id,
          w,
          async (page) => {
            const world = await open(page, baseURL, path, setup, w);
            await drive(page, world);
          },
          {
            base: "/dev/mock/f12-ops2",
            pairs: PAIRS,
            blur: true,
            ...(STICKY_ROWS.has(row) && w < 1440 ? { skip: ["unsaved:y"] } : {}),
          },
        );
        expect(bad, bad.join("\n")).toEqual([]);
      });
});

// ---- 開く・トグル ----

test.describe("K-1518 開く・トグル", () => {
  test("K1518-UI-014 入口：いまのプランの札「Claude から使う」→ /ops/skills/plans/mcp・札が今の印・読む口 1 回", async ({
    page,
    baseURL,
  }) => {
    const w = await open(page, baseURL, "/ops/skills/plans");
    await btn(page, "Claude から使う").click();
    await expectArrived(page, /\/ops\/skills\/plans\/mcp$/);
    await expect(btn(page, "Claude から使う")).toHaveAttribute("aria-pressed", "true");
    await expect.poll(() => countMcp(w.mcp, "GET /api/v1/ops/mcp_plan_caps")).toBe(1);
  });

  test("K1518-UI-015 既定：12 のまとまりが口の並び・3 つの列・トグル 36 個が全部「できる」・保存は押せない（変えたところがありません）・帯なし", async ({
    page,
    baseURL,
  }) => {
    await open(page, baseURL);
    const table = page.locator(".k-f12-rt");
    for (const g of CAPS_A.groups) await expect(table.getByText(g.label, { exact: true }).first()).toBeVisible();
    await expect(page.getByRole("switch")).toHaveCount(36);
    await expect(page.locator('[role="switch"][aria-checked="true"]:visible')).toHaveCount(36);
    await expect(table.getByText("21 か所 ・ Claude 4", { exact: true }).first()).toBeVisible();
    const save = page.locator(".k-page-head").getByRole("button", { name: OPEN_CONFIRM, exact: true });
    await expect(save).toHaveAttribute("aria-disabled", "true");
    await expect(save).toHaveAttribute("title", "変えたところがありません");
    await expect(bar(page)).toHaveCount(0);
  });

  test("K1518-UI-016 トグル：押すとその場で「できない」・「変える」の札・帯「変えたところ 1 つ」・保存が押せる。もう一度押すと元に戻り帯が消える。口は書かない", async ({
    page,
    baseURL,
  }) => {
    const w = await open(page, baseURL);
    const s = sw(page, "チームで実行");
    await s.click();
    await expect(s).toHaveAttribute("aria-checked", "false");
    await expect(page.locator(".k-pm-cell[data-changed]:visible")).toHaveCount(1);
    await expect(page.locator(".k-pm-cell[data-changed]:visible")).toContainText("できない");
    await expect(page.locator(".k-pm-cell[data-changed]:visible")).toContainText("変える");
    await expect(bar(page)).toContainText("変えたところ 1 つ");
    await expect(
      page.locator(".k-page-head").getByRole("button", { name: OPEN_CONFIRM, exact: true }),
    ).not.toHaveAttribute("aria-disabled", "true");
    await s.click();
    await expect(s).toHaveAttribute("aria-checked", "true");
    await expect(bar(page)).toHaveCount(0);
    expect(writes(w)).toBe(0);
  });

  test("K1518-UI-017 元に戻す：3 つ変えた帯の「元に戻す」で全部が前の値・帯と札が消える", async ({ page, baseURL }) => {
    await open(page, baseURL);
    await toggle3(page);
    await expect(bar(page)).toContainText("変えたところ 3 つ");
    await bar(page).getByRole("button", { name: "元に戻す", exact: true }).click();
    await expect(page.locator('[role="switch"][aria-checked="true"]:visible')).toHaveCount(36);
    await expect(page.locator(".k-pm-cell[data-changed]:visible")).toHaveCount(0);
    await expect(bar(page)).toHaveCount(0);
  });

  test("K1518-UI-018 確かめ：影響の口に閉じる物だけ（12 の並び）が 1 回 → 変わること 3 行・影響の数 3 つ・表 4 行・ほか 4 か所・起きること・知らせの決まった字", async ({
    page,
    baseURL,
  }) => {
    const w = await open(page, baseURL);
    await openConfirm(page);
    await expect.poll(() => w.mcp.bodies.impact).toEqual([{ closed: { free: ["handover", "run"], team: ["run"] } }]);
    const d = dialog(page);
    await expect(d.locator(".k-op-card").first()).toContainText("無料 ・ 渡す");
    await expect(d.locator(".k-op-card").first()).toContainText("チーム ・ 実行");
    await expect(d.locator(".k-op-card").first()).toContainText("できる → できない");
    await expect(d).toContainText("8 か所");
    await expect(d).toContainText("この 30 日に使った（無料 3・チーム 5）");
    await expect(d).toContainText("23 人");
    await expect(d).toContainText("158 回");
    await expect(d.locator(".k-f12-rt tbody tr")).toHaveCount(4);
    await expect(d).toContainText("そら工房");
    await expect(d).toContainText("渡す・実行");
    await expect(d).toContainText("ほか 4 か所（すべて見る）");
    await expect(d).toContainText("使っていた 8 か所の管理者に鈴で知らせる（文は下）");
    await expect(d.getByLabel("会社の管理者への知らせ")).toHaveValue(
      "いまのプランでは、Claude から使える Kaname の操作の一部が使えなくなりました。プランを変えると使えます",
    );
    expect(countMcp(w.mcp, "PUT ")).toBe(0);
  });

  test("K1518-UI-019 理由：空と空白だけは保存が押せず「理由を書いてください」・書くと押せる・501 字は 500 字で止まる", async ({
    page,
    baseURL,
  }) => {
    await open(page, baseURL);
    await openConfirm(page);
    const d = dialog(page);
    const reason = d.getByLabel(/^理由\*?$/);
    await expectDisabled(d.getByRole("button", { name: SAVE_LABEL, exact: true }));
    await expect(d.getByText("理由を書いてください", { exact: true })).toBeVisible();
    await reason.fill("　 \n");
    await expectDisabled(d.getByRole("button", { name: SAVE_LABEL, exact: true }));
    await reason.fill("あ".repeat(501));
    await expect(reason).toHaveValue("あ".repeat(500));
    await reason.fill(REASON);
    await expect(d.getByRole("button", { name: SAVE_LABEL, exact: true })).toBeEnabled();
    await expect(d.getByText("理由を書いてください", { exact: true })).toHaveCount(0);
  });
});

// ---- 保存 ----

test.describe("K-1518 記録", () => {
  test("K1518-UI-032 記録：値段の記録と可否の記録が時刻の新しい順に 1 つ・種類の札で ?kind=mcp／price・プランの札と重ねられる・戻るで戻る・知らない ?kind=foo は「すべて」", async ({
    page,
    baseURL,
  }) => {
    await open(
      page,
      baseURL,
      HISTORY,
      (x) => void (x.mcp.on.caps = () => ({ status: 200, body: { data: CAPS_SAVED } })),
    );
    const feed = page.locator(".k-op-feed li");
    await expect(feed).toHaveCount(6);
    await expect(feed.first()).toContainText("12/06 10:12");
    await expect(feed.first()).toContainText("が Claude から使える物を変えた");
    await expect(feed.first()).toContainText(
      `無料：渡す・実行 できる → できない ／ チーム：実行 できる → できない ・ 理由：${REASON}`,
    );
    const kinds = page.getByRole("group", { name: "記録の種類", exact: true });
    await kinds.getByRole("button", { name: "Claude から使う", exact: true }).click();
    await expectArrived(page, /\/history\?kind=mcp$/);
    await expect(feed).toHaveCount(1);
    await kinds.getByRole("button", { name: "値段と中身", exact: true }).click();
    await expectArrived(page, /\/history\?kind=price$/);
    await expect(feed).toHaveCount(5);
    await kinds.getByRole("button", { name: "Claude から使う", exact: true }).click();
    await page
      .getByRole("group", { name: "プラン", exact: true })
      .getByRole("button", { name: "ビジネス", exact: true })
      .click();
    await expectArrived(page, /\/history\?plan=business&kind=mcp$/);
    await expect(page.locator(".k-op-feed li")).toHaveCount(0);
    await page.goBack();
    await expectArrived(page, /\/history\?kind=mcp$/);
    await expect(feed).toHaveCount(1);
    await page.goto(`${local(baseURL)}${HISTORY}?kind=foo`);
    await expect(feed).toHaveCount(6);
    await expect(kinds.getByRole("button", { name: "すべて", exact: true })).toHaveAttribute("aria-pressed", "true");
  });

  test("K1518-UI-033 記録で可否が読めない（503）：すべて・Claude から使う は E-PAGE-007・値段と中身は値段の 5 行", async ({
    page,
    baseURL,
  }) => {
    await open(
      page,
      baseURL,
      `${HISTORY}?kind=mcp`,
      (x) => void (x.mcp.on.caps = () => ({ status: 503, body: { code: "E-PAGE-003" } })),
    );
    await expect(page.locator(".k-state")).toBeVisible();
    await page.goto(`${local(baseURL)}${HISTORY}?kind=price`);
    await expect(page.locator(".k-op-feed li")).toHaveCount(5);
  });
});

// ---- ファイル（ブラウザ不要） ----

test("K1518-MK-001 下絵の 13 状態は持ち主 K-1518（ticket と leaf）で、本番の部品で描く（下絵の置き場に表・トグル・確かめを持たない）", () => {
  const mine = entries("f12-ops2").filter((r) => r.id.startsWith("oq-plan-mcp"));
  expect(mine.map((r) => r.id).sort()).toEqual(STATES.map(([, id]) => id).sort());
  for (const r of mine) {
    expect(r.ticket, r.id).toBe("K-1518");
    expect(r.leaf, r.id).toBe("K-1518");
  }
  const dir = join(ROOT, "apps/web/app/(dev)/dev/mock/f12-ops2");
  for (const f of ["plan-mcp-v105.tsx", "plan-mcp-v105-matrix.tsx", "plan-mcp-v105.css"])
    expect(existsSync(join(dir, f)), f).toBe(false);
  expect(strip(read(join(dir, "render-v105.tsx")))).toMatch(/from "@\/features\/F12\/ops-plan-mcp\/plan-mcp-views"/);
});

test('K1518-MK-002 入り切りは共通の部品 1 つ（components/k/switch.tsx）：ops-plan-mcp の部品は role="switch" を自分で組まない', () => {
  const dir = join(ROOT, "apps/web/features/F12/ops-plan-mcp");
  const matrix = strip(read(join(dir, "plan-mcp-matrix.tsx")));
  expect(matrix).toMatch(/from "@\/components\/k\/switch"/);
  for (const f of ["plan-mcp-matrix.tsx", "plan-mcp-views.tsx", "plan-mcp-screen.tsx"])
    expect(strip(read(join(dir, f))), f).not.toMatch(/role="switch"/);
  expect(read(join(ROOT, "apps/web/components/k/switch.tsx"))).toMatch(/role="switch"/);
});
