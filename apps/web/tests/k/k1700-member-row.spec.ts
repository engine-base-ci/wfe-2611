// K-1700「メンバーの一覧：行の「⋯」を 3 つにし、人を押すと 1 人の画面へ飛ぶ」の画面の試験（実 Chrome）。
//   「⋯」の中身と行き先は K818-UI-016・017（書き直した）。ここは、行のどこを押すと飛ぶか・飛ばないかを見る。
//   ログイン・外枠・役は本物。メンバーの口は f10-kit.ts の mockApi で網の手前で差し替える。固定の待ちは使わない
import { expect, test, type Locator, type Page } from "@playwright/test";
import { signupViaApi } from "../_lib/api";
import { expectArrived } from "../_lib/arrive";
import { ID, WS_NAME, mockApi, openAt } from "./f10-kit";

const PATH = "/members";
const SUZUKI = new RegExp(`/members/${ID.suzuki}$`);
const rowOf = (page: Page, who: string): Locator =>
  page.getByRole("region", { name: "営業", exact: true }).locator(".k-f10m-row").filter({ hasText: who });

let owner: Awaited<ReturnType<typeof signupViaApi>>;
test.beforeAll(async () => {
  owner = await signupViaApi(WS_NAME);
});

async function openList(page: Page, width: number): Promise<void> {
  await mockApi(page);
  await openAt(page, owner.token, PATH, width);
  await expect(page.locator(".k-f10m-group")).toHaveCount(3);
}

/** 部品の真ん中を、人が押すのと同じに座標で押す（名前のリンクの当たりが上に重なっていても、その点を押す） */
async function clickAt(page: Page, target: Locator): Promise<void> {
  await target.scrollIntoViewIfNeeded();
  const b = await target.boundingBox();
  if (!b) throw new Error("押す所が画面に無い");
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
}

for (const width of [1440, 375]) {
  test(`K1700-UI-001 幅 ${width}：人の印・メール・最後に使った日のどこを押しても、その人の画面 /members/<id> が開く`, async ({
    page,
  }) => {
    await openList(page, width);
    for (const part of [".k-inv-avatar", ".k-inv-who > .k-inv-sub", ".k-f10m-last"]) {
      await clickAt(page, rowOf(page, "鈴木 一郎").locator(part));
      await expectArrived(page, SUZUKI);
      await page.goBack();
      await expect(page.locator(".k-f10m-group")).toHaveCount(3);
    }
  });

  test(`K1700-UI-002 幅 ${width}：役割の選ぶ欄と「⋯」は、押しても画面を移らずに自分の一覧を開く`, async ({ page }) => {
    await openList(page, width);
    await clickAt(page, rowOf(page, "鈴木 一郎").getByRole("combobox"));
    await expect(page.getByRole("option")).toHaveCount(4);
    await expect(page).toHaveURL(/\/members$/);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("option")).toHaveCount(0);
    await clickAt(page, rowOf(page, "鈴木 一郎").getByRole("button", { name: "鈴木 一郎のほかの操作", exact: true }));
    await expect(page.getByRole("menuitem")).toHaveCount(3);
    await expect(page).toHaveURL(/\/members$/);
  });
}

test("K1700-UI-003 人の行のリンクは名前の 1 つだけ（キーボードの Enter でも開く）・招待中の行にはリンクが無い", async ({
  page,
}) => {
  await openList(page, 1440);
  await expect(rowOf(page, "kimura@engine-base.example").getByRole("link")).toHaveCount(0);
  const link = rowOf(page, "鈴木 一郎").getByRole("link");
  await expect(link).toHaveCount(1);
  await expect(link).toHaveAttribute("href", `/members/${ID.suzuki}`);
  await link.focus();
  await page.keyboard.press("Enter");
  await expectArrived(page, SUZUKI);
});
