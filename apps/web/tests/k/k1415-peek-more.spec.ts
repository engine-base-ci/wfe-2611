// K-1415「右の窓（①）の頭の「…」（ほかの操作）を、詳細の頁の「…」と同じ並びでつなぐ（answer=202d095f085f）」の画面の試験（実 Chrome・実装より先に積む）。
//   「…」の中身は詳細の頁と同じ部品（features/F4/detail-more の DetailMore と、段 8 の差し込み口 F7.MoreMenuSlot の「消す」）。
//   窓の中の詳細（TicketDetailSide）が、窓の頭の「…」の置き場（peek-host が渡す）に差し込む。② 中央の窓には「…」を出さない（下絵どおり）。
//   口は網の手前で差し替える（tests/k/list-mock.ts）。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Page, type Route } from "@playwright/test";
import { idOf, items, mockList, ok, open } from "./list-mock";
import { PLAIN } from "./delete-mock";
import { expandBtn, expectPeek, head, moreBtn, peek, rectOf } from "./peek-kit";
import { expectArrived } from "../_lib/arrive";

const ALL = "/tickets?view=all";
const rowLink = (page: Page, i: number) =>
  page
    .locator('table.k-list-table[aria-label="チケットの一覧"] tbody tr[data-ticket]')
    .nth(i - 1)
    .getByRole("link", { name: `チケット ${i}`, includeHidden: true });

async function openPeek(page: Page): Promise<void> {
  await mockList(page, { list: () => ok(items(3), { next_cursor: null }) });
  await open(page, ALL);
  await rowLink(page, 1).click();
  await expectPeek(page, "side");
  await expect(peek(page).getByRole("heading", { level: 2 })).toHaveText("チケット 1");
}

test("K1415-UI-001 ① の「…」を押す：詳細の頁と同じ並び（複製する・ほかのグループへ移す・種別を変える・ひな形にする・リンクをコピー・版と差分を見る・実行の記録を見る・消す）の箱が、窓の頭の「…」の下に窓より上で開く。「…」は窓の頭に 1 つだけ（中身の側に 2 つ目を出さない）", async ({
  page,
}) => {
  await openPeek(page);
  await expect(peek(page).getByRole("button", { name: "ほかの操作", exact: true })).toHaveCount(1);
  await expect(moreBtn(page)).not.toHaveAttribute("aria-disabled", "true");
  await moreBtn(page).click();
  const menu = page.getByRole("menu");
  await expect(menu).toBeVisible();
  await expect(menu.getByRole("menuitem")).toHaveText([
    /複製する/,
    /ほかのグループへ移す/,
    /種別を変える/,
    /ひな形にする/,
    /リンクをコピー/,
    /版と差分を見る/,
    /実行の記録を見る/,
    /消す/,
  ]);
  const r = await rectOf(menu.getByRole("menuitem", { name: /複製する/ }));
  expect(
    await page.evaluate(
      ([x, y]) => !!document.elementFromPoint(x!, y!)?.closest('[role="menu"]'),
      [r.x + r.w / 2, r.y + r.h / 2],
    ),
  ).toBe(true);
  const b = await rectOf(moreBtn(page));
  expect(r.y).toBeGreaterThanOrEqual(b.bottom - 1);
});

test("K1415-UI-002 「版と差分を見る」を押す：/tickets/<id>/versions に移る（窓は無い）", async ({ page }) => {
  await openPeek(page);
  await moreBtn(page).click();
  await page.getByRole("menuitem", { name: /版と差分を見る/ }).click();
  await expectArrived(page, new RegExp(`/tickets/${idOf(1)}/versions$`));
  await expect(page.locator('[role="dialog"].k-peek')).toHaveCount(0);
});

test("K1415-UI-003 「複製する」を押す：複製する の小窓が窓より上に開く。やめて閉じると焦点は窓の頭の「…」へ戻り、窓は開いたまま", async ({
  page,
}) => {
  await openPeek(page);
  await moreBtn(page).click();
  await page.getByRole("menuitem", { name: /複製する/ }).click();
  const dup = page.getByRole("dialog", { name: "複製する", exact: true });
  await expect(dup).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dup).toHaveCount(0);
  await expectPeek(page, "side");
  await expect.poll(() => moreBtn(page).evaluate((e) => e === document.activeElement)).toBe(true);
});

test("K1415-UI-004 「消す」を押す：消す前の下見の口（GET /tickets/<id>/delete-preview）を 1 回読み、「このチケットを消しますか」の小窓が窓より上に開く。「やめる」で閉じると窓は開いたまま", async ({
  page,
}) => {
  let previews = 0;
  await openPeek(page);
  await page.route(new RegExp(`/api/v1/tickets/${idOf(1)}/delete-preview$`), (route: Route) => {
    previews += 1;
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ data: PLAIN, meta: {} }),
    });
  });
  await moreBtn(page).click();
  await page.getByRole("menuitem", { name: "消す", exact: true }).click();
  const dlg = page.getByRole("dialog", { name: "このチケットを消しますか", exact: true });
  await expect(dlg).toBeVisible();
  await expect.poll(() => previews).toBe(1);
  await dlg.getByRole("button", { name: "やめる", exact: true }).click();
  await expect(dlg).toHaveCount(0);
  await expectPeek(page, "side");
});

test("K1415-UI-005 ② 中央の窓には「…」を出さない（下絵 v104-peek-center どおり）。① に戻した後の直の開き（?open=EG-101）でも ① の「…」は押せる", async ({
  page,
}) => {
  await openPeek(page);
  await expandBtn(page).click();
  await expectPeek(page, "center");
  await expect(head(page).getByRole("button", { name: "ほかの操作" })).toHaveCount(0);
  await open(page, `${ALL}&open=EG-101`);
  await expectPeek(page, "side");
  await expect(peek(page).getByRole("heading", { level: 2 })).toHaveText("チケット 1");
  await expect(moreBtn(page)).not.toHaveAttribute("aria-disabled", "true");
});

test("K1415-UI-006 中身を読み込んでいる間・見つからないとき（?open=EG-999）は「…」は押せない形（aria-disabled）", async ({
  page,
}) => {
  await mockList(page, {
    list: (q) => (q.get("q") === "EG-999" ? ok([], { next_cursor: null }) : ok(items(3), { next_cursor: null })),
  });
  await open(page, `${ALL}&open=EG-999`);
  await expectPeek(page, "side");
  await expect(peek(page).getByRole("heading", { level: 2, name: /見つかりませんでした/ })).toBeVisible();
  await expect(moreBtn(page)).toHaveAttribute("aria-disabled", "true");
});
