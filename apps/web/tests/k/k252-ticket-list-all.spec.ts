// K-252「チケットの一覧の画面（一覧・グループの一覧・横に詳細）をキャンバスに合わせる」の画面の試験（実 Chrome・実装より先に積む）。
//   正のモック：04_design/canvas の List（グループで絞った一覧・検索条件の箱）。一覧の画面の親 K-223 の子（もう 1 本は K-251）。
//   口は網の手前で差し替える（tests/k/list-mock.ts）。列は決めた 7 つ（D-128.15・D-128.25・D-128.26）と「もっと見る」（PM の決め）。
//   キャンバスに在ってまだ使えない物はグレーで押せない（D-145.9）。本当の値が無い数は空（総数は返さない・K-92）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test } from "@playwright/test";
import {
  CFG,
  SALES,
  WIDTHS,
  compareGroup,
  expectDisabled,
  head,
  idOf,
  item,
  items,
  mockList,
  ok,
  open,
  overflowX,
  rowsOf,
  table,
  views,
} from "./list-mock";

test("K252-UI-001 幅 1440 で行を押す：一覧の右に詳細が開き URL が ?open=<番号>・列は 7 つのまま", async ({ page }) => {
  await mockList(page);
  await open(page);
  await rowsOf(page).first().getByRole("link", { name: "チケット 1" }).click();
  await expect(page).toHaveURL(/\/tickets\?open=EG-101$/);
  const side = page.getByRole("complementary", { name: "チケットの詳細" });
  await expect(side).toContainText("チケット 1");
  const t = await table(page).boundingBox();
  const s = await side.boundingBox();
  expect(s!.x).toBeGreaterThanOrEqual(t!.x + t!.width - 1);
  await expect(table(page).getByRole("columnheader")).toHaveCount(7);
});

test("K252-UI-002 幅 1200 で行を押す：詳細が右に開き、列は 番号・題名・種別・状態・担当者 の 5 つ・左のメニューは 56px", async ({
  page,
}) => {
  await mockList(page);
  await open(page, "/tickets", 1200);
  await rowsOf(page).first().getByRole("link", { name: "チケット 1" }).click();
  await expect(page.getByRole("complementary", { name: "チケットの詳細" })).toBeVisible();
  const heads = (await table(page).getByRole("columnheader").allInnerTexts()).map((h) => h.trim());
  expect(heads).toEqual(["番号", "題名", "種別", "状態", "担当者"]);
  const nav = page.getByRole("navigation", { name: "メニュー", exact: true });
  await expect.poll(() => nav.evaluate((e) => Math.round(e.getBoundingClientRect().width))).toBe(56);
});

test("K252-UI-003 幅 768 で行を押す：/tickets/<id> に移る", async ({ page }) => {
  await mockList(page);
  await open(page, "/tickets", 768);
  await rowsOf(page).first().getByRole("link", { name: "チケット 1" }).click();
  await expect(page).toHaveURL(new RegExp(`/tickets/${idOf(1)}$`));
});

test("K252-UI-004 題名か番号で絞る欄：続けて打っても口は打ち終わってから 1 回（最後の字で）・答えの 1 件だけが出る", async ({
  page,
}) => {
  const m = await mockList(page, {
    list: (q) => {
      const word = q.get("q") ?? "";
      return word === ""
        ? ok(items(3), { next_cursor: null })
        : ok(word === "EG-102" ? [item(2)] : [item(9)], { next_cursor: null });
    },
  });
  await open(page);
  await views(page).getByRole("link", { name: "一覧" }).click();
  await expect(rowsOf(page)).toHaveCount(3);
  const before = m.listCalls.length;
  await page.getByRole("textbox", { name: "題名か番号で絞る" }).pressSequentially("EG-102", { delay: 30 });
  await expect(rowsOf(page)).toHaveCount(1);
  await expect(table(page)).toContainText("EG-102");
  const typed = m.listCalls.slice(before).map((q) => q.get("q"));
  expect(typed).toEqual(["EG-102"]);
  expect(m.listCalls.at(-1)?.get("view")).toBe("all");
});

test("K252-UI-005 グループで絞った一覧（/tickets?scope=<id>）：h1 はグループの名前・口に scope_id", async ({
  page,
}) => {
  const m = await mockList(page);
  await open(page, `/tickets?scope=${SALES}`);
  await expect(head(page).locator("h1")).toHaveText("営業");
  await expect.poll(() => m.listCalls.at(-1)?.get("scope_id")).toBe(SALES);
});

test("K252-UI-006 一覧・グループの一覧・横の詳細を 320・375・768・1024・1440 で開き、どれも横溢れ 0・見出しの左の端が画面の中", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await mockList(page, { list: (q) => (q.get("cursor") ? ok([item(51)]) : ok(items(50), { next_cursor: "c1" })) });
  const bad: string[] = [];
  for (const w of WIDTHS)
    for (const path of ["/tickets?view=all", `/tickets?scope=${SALES}`, "/tickets?view=all&open=EG-101"]) {
      await open(page, path, w);
      await expect(rowsOf(page)).toHaveCount(50);
      const o = await overflowX(page);
      if (o !== 0) bad.push(`${path} 幅 ${w}：${o}px`);
      const x = await head(page)
        .locator("h1")
        .evaluate((e) => e.getBoundingClientRect().left);
      if (x < 0) bad.push(`${path} 幅 ${w}：見出しの左の端 ${x}`);
    }
  expect(bad).toEqual([]);
});

test("K252-UI-007 検索条件の箱（キャンバス List）：言葉の欄は使える（題名か番号で絞る）・かんたん・詳しく・検索条件を保存・畳む・状態の札・親子・種別・分類・節目・担当者・AI に任せている はグレーで押せない（D-145.9）", async ({
  page,
}) => {
  const m = await mockList(page);
  await open(page, "/tickets?view=all");
  const box = page.getByRole("region", { name: "検索条件" });
  await expect(box.getByRole("textbox", { name: "題名か番号で絞る" })).toBeEnabled();
  for (const t of ["かんたん", "詳しく", "検索条件を保存", "畳む"])
    await expectDisabled(page, box.locator('[aria-disabled="true"]', { hasText: t }).first(), t);
  for (const t of ["状態", "親子", "種別", "分類", "節目", "担当者", "AI に任せている"]) {
    const it = box.locator('[aria-disabled="true"]', { hasText: t }).first();
    await expectDisabled(page, it, t);
  }
  expect(m.otherCalls.filter((c) => !c.startsWith("GET "))).toEqual([]);
});

test("K252-UI-008 表の上の道具：まとめて操作・CSV で取り込む・表示設定（列）と行を選ぶ印はグレーで押せない・「全 N 件中」の数は空（総数を返さない）", async ({
  page,
}) => {
  await mockList(page);
  await open(page, "/tickets?view=all");
  const tools = page.locator('[aria-label="一覧の道具"]');
  for (const t of ["まとめて操作", "CSV で取り込む", "表示設定（列）"])
    await expectDisabled(page, tools.locator('[aria-disabled="true"]', { hasText: t }).first(), t);
  for (const v of await tools.locator("[data-value]").allInnerTexts()) expect(v.trim()).toBe("");
  const picks = table(page).getByRole("checkbox");
  expect(await picks.count()).toBeGreaterThan(0);
  for (const c of await picks.all()) {
    await expect(c).toBeDisabled();
    await expect(c).not.toBeChecked();
  }
});

test("K252-UI-009 幅 375・1440：本文の押せるもの（行のリンク・もっと見る・言葉の欄）は 24px 以上", async ({ page }) => {
  await mockList(page, { list: () => ok(items(50), { next_cursor: "c1" }) });
  for (const w of [375, 1440]) {
    await open(page, "/tickets?view=all", w);
    await expect(rowsOf(page)).toHaveCount(50);
    const small = await page.$$eval(
      "#k-main a[href], #k-main button:not([disabled]), #k-main input:not([type=checkbox])",
      (els) =>
        els
          .filter((e) => {
            const r = e.getBoundingClientRect();
            return r.width > 0 && r.height > 0 && (r.width < 24 || r.height < 24);
          })
          .map((e) => e.getAttribute("aria-label") ?? e.textContent?.trim()),
    );
    expect(small, `幅 ${w}`).toEqual([]);
  }
});

{
  const g = CFG.groups.find((x) => x.id === "tickets-list");
  for (const w of g?.widths ?? [1440]) {
    test(`K252-UI-010 tickets-list（${g?.canvas ?? "?"}）幅 ${w}：組が enrolled・持ち主 K-252・鍵が在り、組の値と読み込んだ書体がキャンバスと同じ`, async ({
      browser,
    }) => {
      await compareGroup(browser, g, "K-252", w);
    });
  }
}
