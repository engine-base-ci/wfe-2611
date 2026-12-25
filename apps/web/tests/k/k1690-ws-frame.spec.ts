// K-1690「ワークスペースの管理の会社の帯と第 2 ナビを、全部のタブで同じ形で必ず出す」の画面の試験（実 Chrome）。
//   ログイン・外枠・口・DB は本物（signupViaApi の管理者。網の手前で差し替えない）。
//   「見える」は、描かれているだけでなく、上の帯（.k-bar）の裏に隠れていないことまで見る（前は描いていたのに裏に隠れていた）。
//   行 ID は 11_tickets/K-1690.md の表と 1 対 1
import { expect, test, type Page } from "@playwright/test";
import { signupViaApi } from "../_lib/api";
import { expectArrived } from "../_lib/arrive";
import { WS_NAME, openAt } from "./f10-kit";

const TABS = [
  { name: "メンバー", path: "/members" },
  { name: "チケットの設定", path: "/workspace/ticket-settings" },
  { name: "記録", path: "/audit" },
  { name: "つないだ AI", path: "/workspace/ai" },
  { name: "設定", path: "/settings/company" },
] as const;

const head = (page: Page) => page.locator(".k-inv-ws");
const sub = (page: Page) => page.getByRole("complementary", { name: "ワークスペースの管理の中", exact: true });
const tab = (page: Page, i: number) => sub(page).locator("a.k-me-sub-i").nth(i);

let owner: Awaited<ReturnType<typeof signupViaApi>>;
test.beforeEach(async () => {
  owner = await signupViaApi(WS_NAME);
});

/** 会社の帯が全部のタブで同じ形で、上の帯の裏に隠れていない */
async function expectHead(page: Page, at: string, name = WS_NAME, mark = "株"): Promise<void> {
  await expect(head(page), `${at}：会社の帯は 1 つ`).toHaveCount(1);
  await expect(head(page).locator(".k-inv-ws-name")).toHaveText(name);
  await expect(head(page).locator(".k-inv-ws-mark")).toHaveText(mark);
  await expect(head(page).locator(".k-inv-sub")).toContainText("ワークスペースの管理 ・ あなたは管理者");
  await expect
    .poll(
      async () => {
        const bar = await page.locator(".k-bar").boundingBox();
        const box = await head(page).boundingBox();
        return bar === null || box === null ? null : Math.round(box.y - (bar.y + bar.height));
      },
      { message: `${at}：会社の帯の上の端が、上の帯のすぐ下` },
    )
    .toBe(0);
}

/** 5 つの項目が全部押せるリンク（準備中が無い） */
async function expectTabs(page: Page, now: number): Promise<void> {
  await expect(sub(page).locator("a.k-me-sub-i .k-me-sub-t")).toHaveText(TABS.map((t) => t.name));
  await expect(sub(page).locator('[aria-disabled="true"]')).toHaveCount(0);
  for (const [i, t] of TABS.entries()) await expect(tab(page, i)).toHaveAttribute("href", t.path);
  await expect(tab(page, now)).toHaveAttribute("aria-current", "page");
}

for (const [i, t] of TABS.entries())
  test(`K1690-UI-00${i + 1} ${t.path} を直に開く：会社の帯（印・会社名・あなたは管理者）が上の帯のすぐ下に出て、第 2 ナビの 5 つが全部押せる（準備中 0）`, async ({
    page,
  }) => {
    await openAt(page, owner.token, t.path);
    await expectTabs(page, i);
    await expectHead(page, t.path);
  });

/** 頁を会社の帯の高さの分だけ下げる。流れる箱は本文（.k-me-wrap）か、タブのある頁ではその中の箱（K-1880）。中身の少ない頁でも必ず流れるよう、下に空きを足す */
async function scrollDown(page: Page): Promise<void> {
  await page.addStyleTag({
    content: `.k-tab-panel::after, .k-inv-body::after, .k-me-page:not(:has(.k-tabs-list, .k-inv-tabs))::after
      { content: ""; display: block; flex: none; height: 1200px; }`,
  });
  await expect
    .poll(() =>
      page.evaluate(() => {
        const boxes = [...document.querySelectorAll<HTMLElement>(".k-me-wrap, .k-me-wrap *")];
        const box = boxes.find(
          (b) =>
            /auto|scroll/.test(getComputedStyle(b).overflowY) &&
            b.scrollHeight > b.clientHeight &&
            !b.closest(".k-me-sub"),
        );
        if (!box) return 0;
        box.scrollTop = 60;
        return box.scrollTop;
      }),
    )
    .toBeGreaterThan(0);
}

test("K1690-UI-006 頁を下げたまま次のタブへ：メンバー → チケットの設定 → 記録 → つないだ AI → 記録 → 設定 → つないだ AI → メンバー のどこでも、会社の帯が隠れない", async ({
  page,
}) => {
  await openAt(page, owner.token, TABS[0].path);
  await expectHead(page, TABS[0].path);
  for (const i of [1, 2, 3, 2, 4, 3, 0]) {
    await scrollDown(page);
    await expectHead(page, "下げた後");
    await tab(page, i).click();
    const to = TABS[i]!.path;
    await expectArrived(page, (u) => u.pathname === to, { message: `${to} へ移る` });
    await expectTabs(page, i);
    await expectHead(page, `下げたまま ${to} へ`);
  }
});

test("K1690-UI-007 つないだ AI へ移っても左のメニューを作り直さない（外枠の要素が同じまま）", async ({ page }) => {
  await openAt(page, owner.token, TABS[2].path);
  await expectTabs(page, 2);
  await page.locator(".k-nav").evaluate((el) => el.setAttribute("data-k1690", "kept"));
  await tab(page, 3).click();
  await expectArrived(page, (u) => u.pathname === TABS[3].path, { message: "つないだ AI へ移る" });
  await expectTabs(page, 3);
  await expect(page.locator('.k-nav[data-k1690="kept"]')).toHaveCount(1);
});

test("K1690-UI-008 設定で会社名を「株式会社ENGINE BASE」から「エンジンベース株式会社」に直すと、ほかのタブの会社の帯も左上も新しい名前と印（最初の 1 字「株」→「エ」）になる（頁を読み直さない）", async ({
  page,
}) => {
  await openAt(page, owner.token, TABS[4].path);
  const box = page.getByLabel("名前", { exact: true });
  await expect(box).toHaveValue(WS_NAME);
  await box.fill("エンジンベース株式会社");
  await box.press("Enter");
  await expect(head(page).locator(".k-inv-ws-name")).toHaveText("エンジンベース株式会社");
  await tab(page, 0).click();
  await expectArrived(page, (u) => u.pathname === TABS[0].path, { message: "メンバーへ移る" });
  await expectHead(page, TABS[0].path, "エンジンベース株式会社", "エ");
  await expect(page.locator(".k-nav-top .k-ws-mark")).toHaveText("エ");
});

test("K1690-UI-009 スマホ幅 375：「ワークスペースの管理 › いまの項目 ▾」を開いて「記録」を押すと記録へ移る。会社の帯も出ている", async ({
  page,
}) => {
  await openAt(page, owner.token, TABS[1].path, 375);
  await expect(head(page)).toBeVisible();
  await sub(page)
    .getByRole("button", { name: /^ワークスペースの管理 › チケットの設定/ })
    .click();
  const items = page.getByRole("menuitem");
  await expect(items).toHaveText(TABS.map((t) => t.name));
  await items.filter({ hasText: "記録" }).click();
  await expectArrived(page, (u) => u.pathname === TABS[2].path, { message: "記録へ移る" });
  await expect(head(page)).toBeVisible();
  await expect(sub(page).getByRole("button", { name: /^ワークスペースの管理 › 記録/ })).toBeVisible();
});
