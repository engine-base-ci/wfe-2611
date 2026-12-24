// K-1599「ページを足した直後、木の親フォルダが開かない事がある」の画面の試験（実 Chrome）。
//   起きていたこと：「書き始める」は木の読み直しを待たずに新しいページへ移る。移った先が、読み直す前の木（新しいページが無い）で先に描かれると、
//   「初めから開くフォルダ」がそこで空振りして二度と試さず、後から新しい木が届いても親のフォルダ（経理）が閉じたままだった（K684-UI-003 がときどき赤）。
//   この試験は木の読み直しの答えを hold() で止めて、その順（移る → 古い木で描く → 新しい木が届く）を必ず作る。固定の待ちは使わない。
//   ログイン・外枠・役は本物。ナレッジの口だけ網の手前で差し替える（knowledge-mock.ts）。本人の Bridge（127.0.0.1:38617）は届かせない。
//   行 ID は 11_tickets/K-1599.md の表と 1 対 1。テストはチケットを切る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Locator, type Page } from "@playwright/test";
import { loginAs, signupViaApi } from "../_lib/api";
import { expectArrived } from "../_lib/arrive";
import { F_KEIRI, P_INVOICE, P_NEW, mockKnowledge } from "./knowledge-mock";

const TREE = 'aside[aria-label="ナレッジの木"]';
const CARD = "article.k-f9-card";
const DLG = ".k-dialog";
const TITLE = "お詫びのメールの決まり";

let owner: Awaited<ReturnType<typeof signupViaApi>>;
test.beforeAll(async () => {
  owner = await signupViaApi("株式会社ENGINE BASE");
});

async function openAt(page: Page, id: string): Promise<void> {
  await page.setViewportSize({ width: 1440, height: 900 });
  await loginAs(page, owner.token);
  await page.goto(`/knowledge/${id}`);
  await expect(page.locator(CARD).getByRole("heading", { level: 1 })).toBeVisible();
}
async function openAdd(page: Page): Promise<Locator> {
  await page.locator(TREE).getByRole("button", { name: "会社の棚にページかフォルダを足す", exact: true }).click();
  const dlg = page
    .locator(DLG)
    .filter({ has: page.getByRole("heading", { name: "ページかフォルダを足す", exact: true }) });
  await expect(dlg).toBeVisible();
  return dlg;
}

test("K1599-UI-001 ページを足す：木の読み直しの答えが、新しいページへ移った後に届いても、親のフォルダ（経理）が開いて新しいページが木に見える", async ({
  page,
}) => {
  const mk = await mockKnowledge(page);
  await openAt(page, P_INVOICE);
  await expect.poll(() => mk.count("tree")).toBe(1);
  const dlg = await openAdd(page);
  await dlg.getByRole("textbox", { name: "題名", exact: true }).fill(TITLE);
  // 木の読み直しの答えを止める（移った先は、新しいページの無い古い木で描かれる）
  const release = mk.hold("tree");
  await dlg.getByRole("button", { name: "書き始める", exact: true }).click();
  await expectArrived(page, new RegExp(`/knowledge/${P_NEW}$`));
  await expect.poll(() => mk.calls.find((x) => x.op === "createPage")?.body).toMatchObject({ folder_id: F_KEIRI });
  await expect.poll(() => mk.count("tree"), "木の読み直しは始まっている（答えは止めてある）").toBe(2);
  await expect.poll(() => mk.count("page", P_NEW), "移った先の画面が描かれ、新しいページを読んだ").toBe(1);
  await expect(page.locator(TREE).getByText(TITLE, { exact: true }), "古い木には新しいページが無い").toHaveCount(0);
  release();
  await expect(page.locator(TREE).getByText(TITLE, { exact: true })).toBeVisible();
  await expect(page.locator(DLG)).toHaveCount(0);
});
