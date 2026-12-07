// K-1363「押せないことの確かめが、手当て（hydration）の前に門の分も disabled と読んで弱くなる」を直す道具
//   （apps/web/tests/_lib/hydrated.ts の hydrated・expectDisabled）の試験（実 Chrome）。正の絵は持たない（試験だけの葉）。
//   手当てが付かない回を決まって作るため、画面の JS（/_next/static/chunks）を網の手前で止める（K-1356 と同じ作り方）。
//   テストはチケットを切る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Page } from "@playwright/test";
import { expectDisabled, hydrated } from "../_lib/hydrated";

const GATE = "[data-k-gate]";
const PLAIN = "/dev/k/showcase";
/** 手当ての後に押せる物（disabled でないボタン） */
const PRESSABLE = `${GATE} button:not([disabled]):not([aria-disabled])`;
const blockJs = (page: Page) => page.route(/\/_next\/static\/chunks\//, (r) => r.abort());
const failure = (p: Promise<unknown>) =>
  p.then(
    () => null,
    (e: unknown) => String(e),
  );

test("K1363-UI-001 手当ての前：直の toBeDisabled は押せるはずのボタンでも通ってしまう（弱さ）。expectDisabled は手当てを待ち、付かないので上限で赤になる", async ({
  page,
}) => {
  await blockJs(page);
  await page.goto(PLAIN);
  const btn = page.locator(PRESSABLE).first();
  await expect(btn).toBeVisible();
  await expect(btn, "門の分で disabled と読まれる（直の確かめの弱さ）").toBeDisabled({ timeout: 1_000 });
  const err = await failure(expectDisabled(btn, { timeout: 1_000 }));
  expect(err, "手当ての無い頁では expectDisabled が通らない").toMatch(/手当て|Timeout|toBeAttached|toHaveCount/);
  const err2 = await failure(hydrated(page));
  expect(err2, "hydrated も手当ての無い頁では通らない").not.toBeNull();
});

test("K1363-UI-002 手当ての後：hydrated は門が全部外れて通り、expectDisabled は押せるボタンを赤にし、押せない物（外枠の準備中の印）は通す", async ({
  page,
}) => {
  await page.goto(PLAIN);
  await hydrated(page);
  await expect(page.locator(`${GATE}:not([data-hydrated])`)).toHaveCount(0);
  const btn = page.locator(PRESSABLE).first();
  const err = await failure(expectDisabled(btn, "押せるボタン", { timeout: 1_000 }));
  expect(err, "手当ての後に押せる物は expectDisabled で赤（押せないはずの物が押せる誤りを拾う）").not.toBeNull();
  const off = page.getByRole("button", { name: "会社を切り替える（準備中）" }); // 外枠の準備中の印（K-138・showcase の KSC-01-013）
  await expect(off).toBeAttached();
  await expectDisabled(off);
});
