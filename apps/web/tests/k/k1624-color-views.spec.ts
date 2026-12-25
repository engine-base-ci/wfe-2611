// K-1624「カレンダー・概要・ガントの棒の色を、状態の色の鍵（colorOf）に」の画面の試験（実 Chrome）。
//   行 ID（K1624-E2E-…）は 11_tickets/K-1624.md の表と 1 対 1。下絵は /dev/mock/v1061-colors の v1061-colors-gantt・-calendar・-overview。
//   会社の状態・種別の色は口の答え（color_key）で変える（設定で色を変えた後の答えと同じ形）。網の手前で差し替え、時計は 2026-11-02 10:00（日本時間）に止める。
//   色の値は試験に写さない：同じ頁に鍵だけを付けた見本を置いて、トークンの解けた値と比べる
import { expect, test, type Locator, type Page } from "@playwright/test";
import { SALES, idOf, item, mockMine, ok } from "./f7-list-mock";
import { open, rowsOf } from "./list-mock";

test.use({ timezoneId: "Asia/Tokyo" });

const NOW = "2026-11-02T10:00:00+09:00";
const THEMES = ["light", "dark"] as const;

interface Stage {
  id: string;
  key: string | null;
  name: string;
  color_key: string;
}
const MASTER = {
  todo: { id: "st-1", key: "todo", name: "未着手", color_key: "teal-light" },
  doing: { id: "st-2", key: "doing", name: "作業中", color_key: "indigo" },
  checking: { id: "st-3", key: "checking", name: "確認中", color_key: "pink" },
  done: { id: "st-4", key: "done", name: "完了", color_key: "green" },
} satisfies Record<string, Stage>;
type StageKey = keyof typeof MASTER;
const BILL = { id: "k-bill", name: "請求", color_key: "brown" };

/** 会社の色（設定で変えると、次に読んだ答えから変わる） */
interface Company {
  stages: Record<StageKey, Stage>;
}
const rowsWith = (c: Company) => {
  const g = (i: number, stage: StageKey, start: string, due: string, o: Record<string, unknown> = {}) =>
    item(i, {
      number: `EG-${i}`,
      title: `題 ${i}`,
      kind: BILL,
      stage: c.stages[stage],
      start_on: start,
      due_on: due,
      ...o,
    });
  return [
    g(300, "doing", "2026-11-02", "2026-11-20"),
    g(301, "checking", "2026-11-02", "2026-11-06", { parent_ticket_id: idOf(300), depth: 2 }),
    g(302, "done", "2026-11-03", "2026-11-07", { parent_ticket_id: idOf(300), depth: 2 }),
    g(303, "todo", "2026-10-30", "2026-11-01", { overdue: true }),
  ];
};
const json = (data: unknown) => ({
  status: 200,
  contentType: "application/json",
  body: JSON.stringify({ data, meta: { limit: 50 } }),
});

async function setup(page: Page): Promise<Company> {
  const c: Company = { stages: { ...MASTER } };
  await mockMine(page, {
    reply: (q) => {
      if (q.get("due") === "none") return ok([], { next_cursor: null });
      const done = q.get("done");
      const rows = rowsWith(c).filter((r) => done === null || (r.stage.key === "done") === (done === "true"));
      return ok(rows, { next_cursor: null });
    },
  });
  await page.route(/\/api\/v1\/ticket_stages(\?|$)/, (r) => r.fulfill(json(Object.values(c.stages))));
  await page.route(/\/api\/v1\/scopes\/[^/]+\/overview(\?|$)/, (r) =>
    r.fulfill(
      json({
        by_stage: Object.values(c.stages).map((stage) => ({ stage, count: 1 })),
        milestones: [
          {
            milestone: { id: idOf(900), name: "11 月の締め", due_on: "2026-11-30", color_key: "sage" },
            total: 2,
            done: 1,
          },
        ],
        recent: [],
        total: 4,
      }),
    ),
  );
  await page.clock.setFixedTime(new Date(NOW));
  return c;
}

/** 明るい・暗いを切り替える（外枠の切り替えと同じ属性） */
const themed = (page: Page, theme: (typeof THEMES)[number]) =>
  page.evaluate((t) => document.documentElement.setAttribute("data-theme", t), theme);

/** その頁の今の見た目での、鍵の 3 つの色と、棒の字・赤の値 */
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
      error: read("--k-error"),
    };
    box.remove();
    return out;
  }, key);
const css = (l: Locator, prop: string) => l.evaluate((el, p) => getComputedStyle(el).getPropertyValue(p), prop);

const barOf = (page: Page, number: string) =>
  page.locator(".wx-bar").filter({ hasText: number }).locator(".k-f7-gantt-bar");
const band = (page: Page) => page.locator('.k-f7-gantt-bar[data-kind="parent"]');
async function openGantt(page: Page) {
  await open(page, `/tickets?view=gantt&scope=${SALES}`);
  await expect(barOf(page, "EG-301")).toBeVisible();
}

test("K1624-E2E-001 ガント：棒は状態の濃い色＋暗い字・完了は淡い地＋線・期限切れは外側の赤い輪・親の帯は親の状態の色（明るい・暗い）。設定で状態の色を変えて開き直すと、棒も凡例も変わる", async ({
  page,
}) => {
  const c = await setup(page);
  await openGantt(page);
  for (const theme of THEMES) {
    await themed(page, theme);
    const pink = await paint(page, "pink");
    await expect(barOf(page, "EG-301")).toHaveAttribute("data-color", "pink");
    await expect(barOf(page, "EG-301"), theme).toHaveCSS("background-color", pink.solid);
    await expect(barOf(page, "EG-301"), theme).toHaveCSS("color", pink.onSolid);

    const green = await paint(page, "green");
    await expect(barOf(page, "EG-302"), theme).toHaveCSS("background-color", green.soft);
    await expect(barOf(page, "EG-302"), theme).toHaveCSS("color", green.ink);
    expect(await css(barOf(page, "EG-302"), "box-shadow"), theme).toContain(green.solid);
    await expect(barOf(page, "EG-302"), theme).toHaveCSS("opacity", "1");

    const todo = await paint(page, "teal-light");
    await expect(barOf(page, "EG-303"), theme).toHaveCSS("background-color", todo.solid);
    await expect(barOf(page, "EG-303"), theme).toHaveCSS("outline-color", todo.error);
    await expect(barOf(page, "EG-303"), theme).toHaveCSS("outline-style", "solid");

    const indigo = await paint(page, "indigo");
    await expect(band(page)).toHaveCount(1);
    await expect(band(page), theme).toHaveCSS("background-color", indigo.solid);
  }
  // 凡例は会社の状態のマスタの順・同じ色
  const legend = page.getByRole("list", { name: "状態の色", exact: true });
  await expect(legend.locator("li").first()).toContainText("未着手");
  const swatch = (name: string) =>
    legend
      .locator("li")
      .filter({ hasText: new RegExp(`^${name}$`) })
      .locator(".k-f7-gantt-swatch");
  await expect(swatch("確認中")).toHaveAttribute("data-color", "pink");

  c.stages = { ...c.stages, checking: { ...MASTER.checking, color_key: "amber" } };
  await openGantt(page);
  await expect(barOf(page, "EG-301")).toHaveAttribute("data-color", "amber");
  await expect(barOf(page, "EG-301")).toHaveCSS("background-color", (await paint(page, "amber")).solid);
  await expect(swatch("確認中")).toHaveAttribute("data-color", "amber");
});

/** タグの見た目（色・大きさ・角・字） */
const faceOf = (l: Locator) =>
  l.evaluate((el) => {
    const s = getComputedStyle(el);
    return {
      color: el.getAttribute("data-color"),
      bg: s.backgroundColor,
      ink: s.color,
      height: s.height,
      radius: s.borderTopLeftRadius,
      size: s.fontSize,
      dot: getComputedStyle(el.querySelector(".k-color-tag-dot")!).backgroundColor,
    };
  });

test("K1624-E2E-002 カレンダー（日の小窓）と概要（数）と自分の行（スマホ）：同じ状態「確認中」が、一覧（K-1623）と同じ色のタグで出る。カレンダーの予定は種別の色", async ({
  page,
}) => {
  await setup(page);
  // 一覧の「確認中」のタグ（K-1623 が替えた形）
  await open(page, `/tickets?view=all&scope=${SALES}`);
  const inList = rowsOf(page).locator(".k-color-tag").filter({ hasText: "確認中" }).first();
  await expect(inList).toBeVisible();
  const list = await faceOf(inList);
  expect(list.color).toBe("pink");
  const hue = ({ color, bg, ink, radius, dot }: typeof list) => ({ color, bg, ink, radius, dot });

  await open(page, `/tickets?view=calendar&scope=${SALES}`);
  const cal = page.locator(".k-f7-calendar-item").filter({ hasText: "EG-301" }).locator(".k-color-tag");
  await expect(cal).toHaveAttribute("data-color", "brown");
  await page.getByRole("button", { name: "11月6日（金）を開く", exact: true }).click();
  const day = page.getByRole("dialog").locator(".k-color-tag").filter({ hasText: "確認中" });
  await expect(day).toBeVisible();
  const dayFace = await faceOf(day);
  expect(hue(dayFace)).toEqual(hue(list));
  // その日の行には種別のタグが 1 つずつ在る。請求のチケット（EG-301）の行だけを見る
  const billRow = page.getByRole("dialog").getByRole("listitem").filter({ hasText: "EG-301" });
  await expect(billRow.locator(".k-color-tag").filter({ hasText: "請求" })).toHaveAttribute("data-color", "brown");

  await open(page, `/tickets?view=overview&scope=${SALES}`);
  const count = page.locator(".k-f7-overview-counts .k-color-tag").filter({ hasText: "確認中" });
  await expect(count).toBeVisible();
  expect(await faceOf(count)).toEqual(dayFace);
  const milestone = page.getByRole("region", { name: "マイルストーン", exact: true }).locator(".k-color-tag");
  await expect(milestone).toHaveAttribute("data-color", "sage");

  await open(page, "/tickets", 375);
  const mine = page.locator(".k-f7-overview-mrow .k-color-tag").filter({ hasText: "確認中" });
  await expect(mine).toBeVisible();
  expect(await faceOf(mine)).toEqual(dayFace);
});

test("K1624-E2E-003 色だけで伝えない：ガントの完了・期限切れ、カレンダーの期限切れは、印（svg）と読み上げの字「完了」「期限切れ」を持つ。凡例にも同じ字が在る", async ({
  page,
}) => {
  await setup(page);
  await openGantt(page);
  const doneMark = barOf(page, "EG-302").getByRole("img", { name: "完了", exact: true });
  await expect(doneMark).toBeVisible();
  await expect(doneMark.locator("svg")).toBeVisible();
  const lateMark = barOf(page, "EG-303").getByRole("img", { name: "期限切れ", exact: true });
  await expect(lateMark).toBeVisible();
  await expect(lateMark.locator("svg")).toBeVisible();
  // ふつうの棒には印が無い
  await expect(barOf(page, "EG-301").getByRole("img")).toHaveCount(0);
  const legend = page.getByRole("list", { name: "状態の色", exact: true });
  await expect(legend).toContainText("完了（淡い）");
  await expect(legend).toContainText("期限切れ");

  await open(page, `/tickets?view=calendar&scope=${SALES}`);
  const late = page.locator(".k-f7-calendar-item").filter({ hasText: "EG-303" });
  await expect(late.getByRole("img", { name: "期限切れ", exact: true })).toBeVisible();
  await expect(
    page.locator(".k-f7-calendar-item").filter({ hasText: "EG-301" }).getByRole("img", { name: "期限切れ" }),
  ).toHaveCount(0);
});
