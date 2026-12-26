// K-1961「カレンダーの日の小窓の『この日が期限のチケットを作る』を押せるようにする」の画面の試験（実 Chrome・K1961-UI-001〜005）。
//   日の小窓の欄に題名を入れて「作る」（Enter でも）を押すと、作る面が道の印（?new=1&title=…&due=YYYY-MM-DD）で開き、題名と期限が入っている。
//   口は足さない：作るのは作る面の口（POST /api/v1/tickets）。過ぎた日の小窓は押せない形のまま。
//   外枠・一覧・口は前からの土台 list-mock.ts と f7-list-mock.ts。時計は page.clock で固定する（2026-11-02 月曜 10:00 日本時間）。
//   テストはチケットを切る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Locator, type Page, type Route } from "@playwright/test";
import { countWrites, expectInert } from "./kit";
import { loaded } from "./create-mock";
import { item, ok, open } from "./list-mock";
import { SALES, mockMine } from "./f7-list-mock";
import { expectDisabled } from "../_lib/hydrated";

test.use({ timezoneId: "Asia/Tokyo" });

const NOW = "2026-11-02T10:00:00+09:00";
const PATH = `/tickets?view=calendar&scope=${SALES}`;
const NEW_ID = "0193c5a0-0000-7000-8000-00000000c961";
const LABEL = "この日が期限のチケットを作る";
const ROWS = [
  item(100, { number: "EG-100", title: "チケット 100", due_on: "2026-11-01" }),
  item(105, { number: "EG-105", title: "チケット 105", due_on: "2026-11-05" }),
];

async function setup(page: Page): Promise<{ posts: Record<string, unknown>[] }> {
  await mockMine(page, {
    reply: (q) => {
      if (q.get("due") === "none") return ok([], { next_cursor: null });
      const from = q.get("due_from") ?? "0000-00-00";
      const to = q.get("due_to") ?? "9999-99-99";
      const hit = ROWS.filter((r) => String(r.due_on) >= from && String(r.due_on) <= to);
      return ok(hit, { next_cursor: null });
    },
  });
  const posts: Record<string, unknown>[] = [];
  await page.route(/\/api\/v1\/me\/ticket-drafts$/, (route: Route) =>
    route.request().method() === "GET"
      ? route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ data: [], meta: {} }) })
      : route.fallback(),
  );
  await page.route(/\/api\/v1\/tickets$/, async (route: Route) => {
    if (route.request().method() !== "POST") return route.fallback();
    posts.push(route.request().postDataJSON() as Record<string, unknown>);
    await route.fulfill({
      status: 201,
      contentType: "application/json",
      body: JSON.stringify({ data: { id: NEW_ID, number: "EG-133", title: "作った" } }),
    });
  });
  await page.clock.setFixedTime(new Date(NOW));
  await open(page, PATH);
  await expect(page.getByRole("table", { name: "2026年 11月", exact: true })).toBeVisible();
  return { posts };
}
const dateBtn = (p: Page, label: string) =>
  p.getByRole("button", { name: `${label}を開く`, exact: true, includeHidden: true });
const dlg = (p: Page, title: string) => p.getByRole("dialog", { name: title, exact: true });
const box = (d: Locator) => d.getByRole("textbox", { name: LABEL, exact: true });
const make = (d: Locator) => d.getByRole("button", { name: "作る", exact: true });
const titleBox = (p: Page) => p.getByRole("textbox", { name: "題名", exact: true });
const dueTrigger = (p: Page) =>
  p
    .locator(".k-datefield")
    .filter({ has: p.locator("#due_on-label") })
    .locator(".k-datefield-trigger");
const paramsOf = (p: Page) => Object.fromEntries(new URL(p.url()).searchParams.entries());

test("K1961-UI-001 正常：11/5 の小窓で題名を入れて「作る」を押すと、道が ?view=calendar&scope=…&new=1&title=…&due=2026-11-05 になり、作る面の題名にその字・期限に 11/5 が入っている（日付を選ぶ のままでない）", async ({
  page,
}) => {
  await setup(page);
  await dateBtn(page, "11月5日（木）").click();
  const d = dlg(page, "11/5（木）");
  await box(d).fill("見積を送る");
  await make(d).click();
  await loaded(page);
  expect(paramsOf(page)).toEqual({ view: "calendar", scope: SALES, new: "1", title: "見積を送る", due: "2026-11-05" });
  await expect(titleBox(page)).toHaveValue("見積を送る");
  await expect(dueTrigger(page)).not.toContainText("日付を選ぶ");
  await expect(dueTrigger(page)).toContainText("11");
});

test("K1961-UI-002 押した結果まで：今日（11/2）の小窓で題名を入れて Enter → 作る面で担当者を選んで「作る」を押すと、作る口の体に title とその日の due_on（2026-11-02）が届く", async ({
  page,
}) => {
  const { posts } = await setup(page);
  await dateBtn(page, "11月2日（月）").click();
  const d = dlg(page, "11/2（月）");
  await box(d).fill("請求書を送る");
  await box(d).press("Enter");
  await loaded(page);
  await page.getByRole("combobox", { name: "担当者" }).click();
  await page.getByRole("option").filter({ hasText: "高本" }).click();
  await page.getByRole("button", { name: "作る", exact: true }).click();
  await expect.poll(() => posts.length).toBe(1);
  await expect.poll(() => posts[0]?.["title"]).toBe("請求書を送る");
  await expect.poll(() => posts[0]?.["due_on"]).toBe("2026-11-02");
});

test("K1961-UI-003 入力：題名が空のまま「作る」を押しても作る面が開き、題名は空・期限だけその日が入る（道に title は付かない）", async ({
  page,
}) => {
  await setup(page);
  await dateBtn(page, "11月5日（木）").click();
  await make(dlg(page, "11/5（木）")).click();
  await loaded(page);
  expect(paramsOf(page)).toEqual({ view: "calendar", scope: SALES, new: "1", due: "2026-11-05" });
  await expect(titleBox(page)).toHaveValue("");
  await expect(dueTrigger(page)).not.toContainText("日付を選ぶ");
});

test("K1961-UI-004 時間：過ぎた日（11/1）の小窓では欄は disabled・「作る」は aria-disabled（訳は title「過ぎた日は期限にできません」）・押しても道は変わらず口も呼ばない", async ({
  page,
}) => {
  await setup(page);
  const writes = countWrites(page);
  await dateBtn(page, "11月1日（日）").click();
  const d = dlg(page, "11/1（日）");
  await expectDisabled(box(d));
  await expect(make(d)).toHaveAttribute("title", "過ぎた日は期限にできません");
  await expectInert(page, make(d), "作る", writes, 1);
  expect(paramsOf(page)).toEqual({ view: "calendar", scope: SALES });
});

test("K1961-UI-005 守り：道の印 due が過ぎた日・形が違う（/tickets?new=1&due=2026-11-01・due=abc）なら、作る面の期限は空（日付を選ぶ）のまま", async ({
  page,
}) => {
  await setup(page);
  for (const due of ["2026-11-01", "abc"]) {
    await open(page, `/tickets?new=1&due=${due}`);
    await loaded(page);
    await expect(dueTrigger(page), due).toContainText("日付を選ぶ");
  }
});
