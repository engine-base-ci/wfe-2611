// K-1615「書いている画面：本文の部品が遅れて出てきた時に、人が打っている題名から焦点を奪わない」の画面の試験（実 Chrome）。
//   起きていたこと：「直す」を押すと本文に焦点を置くが、本文の部品（DocEditor）は押してから遅れて読まれる。出てくる前に題名へ焦点を置いて
//   打ち始めると、出てきた時に焦点が本文へ移り、続きの字が本文に入った（K683-UI-026 がときどき赤：fill の「選ぶ」と「字を入れる」の間に移った）。
//   この試験は、押した後に読まれるスクリプトの答えを止めて、その順（題名を打ち始める → 本文の部品が出る）を必ず作る。固定の待ちは使わない。
//   ログイン・外枠・役は本物。ナレッジの口だけ網の手前で差し替える（knowledge-mock.ts）。本人の Bridge（127.0.0.1:38617）は届かせない。
//   行 ID は 11_tickets/K-1615.md の表と 1 対 1。テストはチケットを切る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Page, type Route } from "@playwright/test";
import { loginAs, signupViaApi } from "../_lib/api";
import { P_EXPENSE, mockKnowledge } from "./knowledge-mock";

const EDIT = 'article[aria-label="ページを書いている"]';
const body = (p: Page) => p.getByRole("textbox", { name: "本文", exact: true });
const titleF = (p: Page) => p.getByRole("textbox", { name: "題名", exact: true });
const edit = (p: Page) => p.getByRole("button", { name: "直す", exact: true });
const saveCalls = (mk: Awaited<ReturnType<typeof mockKnowledge>>) => mk.calls.filter((c) => c.op === "save");

let owner: Awaited<ReturnType<typeof signupViaApi>>;
test.beforeAll(async () => {
  owner = await signupViaApi("株式会社ENGINE BASE");
});

/** これから読まれるスクリプト（/_next/static の .js）の答えを止める。返した関数を呼ぶと全部答える。held は止めた数 */
async function holdScripts(page: Page): Promise<{ release: () => void; held: () => number }> {
  let open = (): void => undefined;
  const gate = new Promise<void>((r) => (open = r));
  let n = 0;
  await page.route(/\/_next\/static\/.*\.js(\?.*)?$/, async (route: Route) => {
    n += 1;
    await gate;
    await route.continue();
  });
  return { release: () => open(), held: () => n };
}

test("K1615-UI-001 「直す」の後、本文の部品が出る前に題名を打ち始める：本文が出ても焦点は題名のまま・続きの字も題名に入る・下書きの体は title だけ（本文には入らない）", async ({
  page,
}) => {
  const mk = await mockKnowledge(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await loginAs(page, owner.token);
  await page.goto(`/knowledge/${P_EXPENSE}`);
  await expect(edit(page)).toBeVisible();
  const scripts = await holdScripts(page);
  await edit(page).click();
  await expect(page.locator(EDIT)).toBeVisible();
  await expect.poll(() => scripts.held(), "本文の部品は押してから読まれる（答えは止めてある）").toBeGreaterThan(0);
  await expect(body(page), "本文の部品はまだ出ていない").toHaveCount(0);
  await titleF(page).focus();
  await page.keyboard.press("End");
  await page.keyboard.type("あ");
  await expect(titleF(page)).toHaveValue("経費の精算あ");
  scripts.release();
  await expect(body(page)).toBeVisible();
  await expect(titleF(page), "本文が出ても焦点は題名のまま").toBeFocused();
  await page.keyboard.type("い");
  await expect(titleF(page)).toHaveValue("経費の精算あい");
  await expect.poll(() => saveCalls(mk).length).toBeGreaterThanOrEqual(1);
  await expect.poll(() => saveCalls(mk).at(-1)?.body).toEqual({ title: "経費の精算あい" });
});

test("K1615-UI-002 「直す」の後、どこにも焦点を置かずに待つ：本文の部品が遅れて出たら、前のとおり本文に焦点が行く", async ({
  page,
}) => {
  await mockKnowledge(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await loginAs(page, owner.token);
  await page.goto(`/knowledge/${P_EXPENSE}`);
  await expect(edit(page)).toBeVisible();
  const scripts = await holdScripts(page);
  await edit(page).click();
  await expect(page.locator(EDIT)).toBeVisible();
  await expect.poll(() => scripts.held()).toBeGreaterThan(0);
  await expect(body(page)).toHaveCount(0);
  scripts.release();
  await expect(body(page)).toBeFocused();
});
