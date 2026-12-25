// K-1626「マイルストーン・追加項目の選択肢・グループの色を 16 色から」の画面の試験（実 Chrome）。
//   行 ID（K1626-E2E-…）は 11_tickets/K-1626.md の表と 1 対 1。下絵は /dev/mock/v1061-colors の v1061-colors-pick-more・-more。
//   ログイン・役は本物（signupViaApi・loginAs）。設定の口は milestones-mock.ts・settings-mock.ts・f10-kit.ts で網の手前で差し替え、
//   保存した色は同じ見本の値から、概要・一覧（f7-list-mock.ts）・詳細（notion-detail-mock.ts）・外枠（shell-answer.ts）にも返す。
//   一覧の表に追加項目の列を描くのは K-1596 の第 2 段なので、一覧では追加項目を選ぶ欄（検索条件の帯）のタグを見る（列のセルの部品は単体の試験が見る）。
//   色の値は試験に写さない（同じ頁に鍵だけを付けた見本を置いて比べる）。固定の待ちは使わない
import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import { COLOR_KEYS, COLOR_NAMES, type ColorKey } from "../../../../packages/contracts/src/colors";
import { loginAs, signupViaApi } from "../_lib/api";
import { kList } from "../_lib/kselect";
import { field as bandField } from "./band-kit";
import { ME, SALES, TASK, idOf, mockMine } from "./f7-list-mock";
import { ID, WS_NAME, membersBody, mockApi, ok as reply, openAt } from "./f10-kit";
import { open, rowsOf } from "./list-mock";
import { M_DEC, mockMilestones, type MMock } from "./milestones-mock";
import { fieldOf } from "./detail-body-mock";
import { MILESTONES, mockNotion, openNotion, propValue } from "./notion-detail-mock";
import { mockPriorities } from "./priorities-mock";
import { F_PJ, fieldsTaka, mockSettings } from "./settings-mock";
import { shellData } from "./shell-answer";

const PATH = "/workspace/ticket-settings";

let owner: Awaited<ReturnType<typeof signupViaApi>>;
test.beforeAll(async () => {
  owner = await signupViaApi(WS_NAME);
});

const tag = (scope: Page | Locator, name: string): Locator =>
  scope.locator(".k-color-tag").filter({ hasText: new RegExp(`^${name}$`) });
const save = (scope: Page | Locator): Locator => scope.getByRole("button", { name: "保存する", exact: true });
/** 作り物のマイルストーンの期日（milestones-mock.ts）より前の日に時計を止める（過ぎると「N 日過ぎ」の字が出る・K-1397） */
const NOW = new Date("2026-12-02T09:00:00+09:00");
const wide = (browser: Browser): Promise<Page> => browser.newPage({ viewport: { width: 1440, height: 900 } });

/** その頁の今の見た目での、鍵の色と、濃い色の上の字の色 */
const paint = (page: Page, key: string) =>
  page.evaluate((k) => {
    const box = document.createElement("span");
    box.setAttribute("data-color", k);
    document.body.appendChild(box);
    const read = (v: string) => {
      box.style.color = `var(${v})`;
      return getComputedStyle(box).color;
    };
    const out = {
      solid: read("--k-tag-solid"),
      soft: read("--k-tag-soft"),
      ink: read("--k-tag-ink"),
      onSolid: read("--k-on-palette-solid"),
    };
    box.remove();
    return out;
  }, key);
async function expectTag(page: Page, l: Locator, key: ColorKey, why: string): Promise<void> {
  await expect(l, why).toBeVisible();
  await expect(l, why).toHaveAttribute("data-color", key);
  const p = await paint(page, key);
  await expect(l, `${why} 地`).toHaveCSS("background-color", p.soft);
  await expect(l, `${why} 字`).toHaveCSS("color", p.ink);
}
/** グループの印：四角の地が濃い色・字が暗い字 */
async function expectMark(page: Page, l: Locator, key: ColorKey, why: string): Promise<void> {
  await expect(l, why).toBeVisible();
  await expect(l, why).toHaveAttribute("data-color", key);
  const p = await paint(page, key);
  await expect(l, `${why} 地`).toHaveCSS("background-color", p.solid);
  await expect(l, `${why} 字`).toHaveCSS("color", p.onSolid);
}
/** 16 色が並び、key を選ぶ。見え方のタグが、選んだ色で名前 shown になる */
async function choose(page: Page, g: Locator, key: ColorKey, shown: string): Promise<void> {
  await expect(g.getByRole("radio")).toHaveCount(COLOR_KEYS.length);
  await g.getByRole("radio", { name: COLOR_NAMES[key], exact: true }).check();
  await expectTag(page, tag(g, shown), key, `見え方 ${shown}`);
}
const colors = (scope: Page | Locator): Locator => scope.getByRole("group", { name: "色", exact: true });

async function openSettings(page: Page, tab: "milestones" | "fields", query = ""): Promise<void> {
  await page.clock.setFixedTime(NOW);
  await page.setViewportSize({ width: 1440, height: 900 });
  await loginAs(page, owner.token);
  await page.goto(`${PATH}?tab=${tab}${query}`);
}

/** 保存した色が、概要・詳細・選ぶ欄に同じ色で出るか */
async function expectMilestone(browser: Browser, mk: MMock, key: ColorKey): Promise<void> {
  await expect.poll(() => mk.rows.find((r) => r.id === M_DEC)?.color_key).toBe(key);
  const m = mk.rows.find((r) => r.id === M_DEC)!;
  const ref = { id: m.id, name: m.name, due_on: m.due_on, color_key: m.color_key };

  const over = await wide(browser);
  await over.clock.setFixedTime(NOW);
  await mockMine(over);
  await over.route(/\/api\/v1\/scopes\/[^/]+\/overview(\?|$)/, (r) =>
    r.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        data: { by_stage: [], milestones: [{ milestone: ref, total: 2, done: 1 }], recent: [], total: 2 },
      }),
    }),
  );
  await open(over, `/tickets?view=overview&scope=${SALES}`);
  const box = over.getByRole("region", { name: "マイルストーン", exact: true });
  await expectTag(over, tag(box, m.name), key, "概要");
  await over.close();

  const detail = await wide(browser);
  await detail.clock.setFixedTime(NOW);
  await mockNotion(detail, {
    t: { milestone: ref },
    milestones: [{ ...MILESTONES[0]!, ...ref }, MILESTONES[1]!],
  });
  await openNotion(detail);
  const value = propValue(detail, "マイルストーン");
  await expectTag(detail, tag(value, m.name), key, "詳細");
  await value.getByRole("combobox").click();
  await expectTag(detail, tag(kList(detail), m.name), key, "選ぶ欄の一覧");
  await detail.close();
}

test("K1626-E2E-001 マイルストーンの色を 16 色から選ぶと、見え方と設定の一覧に出て、送るのは選んだ鍵だけ。概要・詳細・選ぶ欄に同じ色で出る", async ({
  page,
  browser,
}) => {
  await mockSettings(page);
  const mk = await mockMilestones(page);
  await openSettings(page, "milestones");
  const line = page.locator("li.k-f9s-stage").filter({ hasText: "12 月の締め" });
  await expectTag(page, line.locator(".k-f9s-stage-row .k-color-tag"), "indigo", "初めの色は藍");
  await page.getByRole("button", { name: "12 月の締めを直す", exact: true }).click();
  const edit = line.locator(".k-f9s-stage-edit");
  await expect(colors(edit).getByRole("radio", { name: COLOR_NAMES.indigo, exact: true })).toBeChecked();
  await choose(page, colors(edit), "pink", "12 月の締め");
  await save(edit).click();
  await expect.poll(() => mk.last("update")).toMatchObject({ id: M_DEC });
  await expect.poll(() => mk.last("update")?.body).toEqual({ color_key: "pink" });
  await expect(edit).toHaveCount(0);
  await expectTag(page, line.locator(".k-f9s-stage-row .k-color-tag"), "pink", "設定の一覧");

  await expectMilestone(browser, mk, "pink");
});

test("K1626-E2E-002 追加項目の選択肢の色を選ぶと、送る体の色はその選択肢だけに付く。詳細の項目と、一覧で追加項目を選ぶ欄に同じ色のタグで出る", async ({
  page,
  browser,
}) => {
  const mk = await mockSettings(page, {
    // どの選択肢もまだ色を選んでいない形から始める
    fields: fieldsTaka().map((f) => ({
      ...f,
      options: f.options.map(({ id, name, position }) => ({ id, name, position })),
    })),
  });
  await openSettings(page, "fields", `&id=${F_PJ}`);
  const form = page.locator('form[aria-label="追加項目「PJコード」を直す"]');
  await expect(form).toBeVisible();
  const toggle = form.getByRole("button", { name: "社内の色を選ぶ", exact: true });
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expectTag(page, toggle.locator(".k-color-tag"), "gray", "色を選んでいない選択肢は灰");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await choose(page, form.getByRole("group", { name: "社内の色", exact: true }), "orange", "社内");
  await save(form).click();
  await expect.poll(() => mk.last("updateField")?.id).toBe(F_PJ);
  await expect
    .poll(() => (mk.last("updateField")?.body["options"] as Record<string, unknown>[]).map((o) => o["color_key"]))
    .toEqual([undefined, undefined, "orange"]);
  const insideNow = () => mk.fields.find((f) => f.id === F_PJ)?.options.find((o) => o.name === "社内");
  await expect.poll(() => insideNow()?.color_key).toBe("orange");
  const inside = insideNow()!;

  const detail = await wide(browser);
  const base = fieldOf(2, "PJコード", "select", inside.id);
  const many = fieldOf(4, "分類", "multi_select", [inside.id]);
  await mockNotion(detail, {
    detail: {
      fields: [
        { ...base, options: [inside] },
        { ...many, options: [inside] },
      ],
    },
  });
  await openNotion(detail);
  await expectTag(detail, tag(propValue(detail, "PJコード"), "社内"), "orange", "詳細の 1 つ選ぶ項目");
  await expectTag(detail, tag(propValue(detail, "分類"), "社内"), "orange", "詳細の複数選ぶ項目");
  await detail.close();

  const list = await wide(browser);
  await mockMine(list);
  await mockPriorities(list);
  await list.route(/\/api\/v1\/ticket_kinds(\?|$)/, (r) =>
    r.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        data: [
          {
            id: TASK,
            name: "タスク",
            sections: [],
            color_key: "teal",
            fields: [{ id: idOf(700), name: "PJコード", field_type: "select", position: 1, options: [inside] }],
          },
        ],
        meta: { limit: 50 },
      }),
    }),
  );
  await open(list, "/tickets?view=all");
  await expect(rowsOf(list)).toHaveCount(3);
  await bandField(list, "PJコード").click();
  await expectTag(list, tag(kList(list), "社内"), "orange", "一覧で追加項目を選ぶ欄");
  await list.close();
});

test("K1626-E2E-003 グループの色を選ぶと、送るのは選んだ鍵だけ。メンバーの画面・左のメニューの印がすぐ変わり、一覧のグループの印・保存した見方の並びに同じ色で出る", async ({
  page,
  browser,
}) => {
  const mk = await mockApi(page);
  const EG = { color: null as string | null };
  const scope = () => ({
    id: ID.EG,
    name: "営業",
    ticket_prefix: "EG",
    color: EG.color,
    parent_id: null,
    layer: null,
    position: 1,
    managers: [],
    member_count: 4,
    created_at: "2026-04-01T00:00:00Z",
  });
  mk.set("scopes", () => reply([scope()]));
  mk.set("members", () => ({
    status: 200,
    body: membersBody({
      ...mk.w,
      groups: mk.w.groups.map((g) => (g.id === ID.EG ? { ...g, color_key: EG.color } : g)),
    }),
  }));
  mk.set("updateScope", (c) => {
    if (typeof c.body?.["color"] === "string") EG.color = c.body["color"];
    return reply(scope());
  });
  const shellGroup = (id: string) => ({
    id,
    name: "営業",
    ticket_prefix: "EG",
    writable: true,
    open_count: 0,
    color_key: EG.color,
  });
  const shell = (id: string, savedViews: unknown[] = []) => ({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({ data: shellData({ groups: [shellGroup(id)], savedViews }) }),
  });
  await page.route(/\/api\/v1\/shell(\?|$)/, (r) => r.fulfill(shell(ID.EG)));

  await openAt(page, owner.token, "/members");
  const card = page.getByRole("region", { name: "営業", exact: true }).locator(".k-inv-code");
  const nav = page.locator('.k-nav-item[data-group="営業"] .k-group-mark');
  await expectMark(page, card, "gray", "色を選んでいないグループ（メンバーの画面）");
  await expectMark(page, nav, "gray", "色を選んでいないグループ（左のメニュー）");
  await page.getByRole("button", { name: "営業を直す", exact: true }).click();
  const dlg = page.getByRole("dialog", { name: "グループを直す", exact: true });
  await choose(page, colors(dlg), "violet", "営業");
  await save(dlg).click();
  await expect.poll(() => mk.last("updateScope")?.body).toEqual({ color: "violet" });
  await expect(dlg).toBeHidden();
  await expectMark(page, card, "violet", "メンバーの画面");
  await expectMark(page, nav, "violet", "左のメニュー");

  const list = await wide(browser);
  await mockMine(list);
  const view = {
    id: idOf(800),
    name: "今月の請求",
    share: "group",
    scope_id: SALES,
    filters: { v: 1, view: "all", params: { done: "false" } },
    columns: ["number", "title", "stage"],
    density: "normal",
    member_id: ME,
    member_name: "高本",
    mine: true,
    can_edit: true,
    created_at: "2026-11-20T00:00:00Z",
    updated_at: "2026-11-20T00:00:00Z",
  };
  await list.route(/\/api\/v1\/shell(\?|$)/, (r) => r.fulfill(shell(SALES, [view])));
  await open(list, `/tickets?view=all&scope=${SALES}`);
  await expect(rowsOf(list)).toHaveCount(3);
  await expectMark(list, list.locator(".k-list-head .k-list-scope-mark"), "violet", "一覧のグループの印");
  await expect(list.getByRole("list", { name: "営業の保存した検索条件", exact: true })).toContainText("今月の請求");
  await expectMark(
    list,
    list.locator('.k-nav-item[data-group="営業"] .k-group-mark'),
    "violet",
    "保存した見方の並びのグループの印",
  );
  await list.close();
});
