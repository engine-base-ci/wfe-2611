// K-184「完了の知らせと続きの絞り・5 本の口をまたぐ守り（ログイン・別の会社・id の形・知らない欄・回数・証跡・混ざらない）」の画面の試験（実 Chrome・口は K-166）。親 K-63 の画面の試験を孫ごとに分けたもの（行 ID と中身は分ける前のまま）。
//   操作要素 1 つ＝仕様の 1 行（07_qa/test-specs/k/approve-complete.md・タスクの列が K-184）＝試験 1 本。口は網の手前で差し替える。土台は ./approve-complete.harness.ts。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { expect, row } from "../../_lib/row";
import { R, A_OPEN, qrow, mockApi, openQueue, reasonBox, openReturn } from "./approve-complete.harness.js";

row(R["K63-UI-015"], async (page) => {
  const m = await mockApi(page);
  m.on.queue = () => ({
    status: 200,
    body: {
      data: [qrow(A_OPEN, { title: '<img src=x onerror="window.__k63=1">請求書' })],
      meta: { limit: 20, counts: { total: 1 } },
    },
  });
  await openQueue(page);
  await expect(page.getByText('<img src=x onerror="window.__k63=1">請求書')).toBeVisible();
  await openReturn(page, "請求書");
  const note = "<script>window.__k63=2</script>宛名を直して";
  await reasonBox(page).fill(note);
  await page.getByRole("button", { name: "差し戻して作り直させる" }).click();
  await expect.poll(() => m.returns.length).toBe(1);
  expect(m.returns[0]!.body).toEqual({ note });
  expect(await page.evaluate(() => (window as unknown as { __k63?: number }).__k63)).toBeUndefined();
});
