// K-1675「チケットの木の一覧を 50 行ずつ読み、もっと見るで続ける」の画面の段の試験（実 Chrome）。
//   下絵：T-69-mock の「1. 一覧」（表の上に「2,000 件中 50 件を表示」・表の下の真ん中に「もっと見る」）。
//   口は一覧の listTickets（tree=true）を網の手前で差し替える（tests/k/list-mock.ts の mockList・木の答えは tests/k/tree-mock.ts）。
//   木の形・開け閉め・幅は k1594-list-tree*.spec.ts が持つ。ここは読みの進み方だけを見る。固定の待ちは使わない。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Locator, type Page } from "@playwright/test";
import { expectDisabled } from "../_lib/hydrated";
import { undoBtn } from "./delete-mock";
import {
  SALES,
  gate,
  idOf,
  item,
  mockList,
  ok,
  open,
  overflowX,
  rowsOf,
  table,
  type ListMock,
  type Reply,
} from "./list-mock";
import { expectPeek } from "./peek-kit";
import { deleteInPeek, listReply, routeDelete, treeFor, treePage, type Row } from "./tree-mock";

const ALL = "/tickets?view=all";
const SCOPED = `/tickets?scope=${SALES}`;

const singles = (n: number, from: number): Row[] => Array.from({ length: n }, (_, k) => item(from + k));
/** 親 1 件と子 n 件（親が先） */
const family = (parent: number, n: number, from: number): Row[] => [
  item(parent, { title: `親 ${parent}` }),
  ...Array.from({ length: n }, (_, k) => item(from + k, { parent_ticket_id: idOf(parent), depth: 2 })),
];
const numbers = (page: Page) => rowsOf(page).locator(".k-list-number").allInnerTexts();
const rowOf = (page: Page, number: string): Locator =>
  rowsOf(page).filter({ has: page.locator(".k-list-number", { hasText: new RegExp(`^${number}$`) }) });
const toggleOf = (page: Page, number: string): Locator =>
  rowOf(page, number).getByRole("button", { name: new RegExp(`^${number} の子 \\d+ 件を(閉じる|開く)$`) });
const tools = (page: Page): Locator => page.locator('[aria-label="一覧の道具"]');
const count = (page: Page): Locator => tools(page).locator("[data-value]");
const allBtn = (page: Page): Locator => tools(page).getByRole("button", { name: /^すべて(閉じる|開く)$/ });
const moreRows = (page: Page): Locator => page.getByRole("button", { name: "もっと見る", exact: true });
const retry = (page: Page): Locator => page.getByRole("button", { name: "もう一度", exact: true });
const search = (page: Page): Locator => page.getByRole("searchbox", { name: "題名か番号で絞る" });
/** 木の口の呼び出し（件数・続きの鍵） */
const treeCalls = (m: ListMock) =>
  m.listCalls.filter((q) => q.get("tree") === "true").map((q) => `${q.get("limit")}:${q.get("cursor") ?? "-"}`);

for (const path of [ALL, SCOPED]) {
  test(`K1675-UI-001 ${path} 開いたときの口は 1 回（limit=50）だけで 50 行。「もっと見る」を押すと次の 50 行が下に足され、読んでいる間は押せない（2 回押しても口は 1 回）。件数は「120 件中 50 件を表示」→「120 件中 100 件を表示」→ 全部出たら「120 件」で「もっと見る」は消える`, async ({
    page,
  }) => {
    const hold = gate();
    const tree = treeFor(singles(120, 1));
    const m = await mockList(page, {
      list: (q) => (q.get("cursor") === "t50" ? hold.wait.then(() => treePage(q, tree)) : treePage(q, tree)),
    });
    await open(page, path);
    await expect(rowsOf(page)).toHaveCount(50);
    await expect(count(page)).toHaveText("120 件中 50 件を表示");
    await expect.poll(() => treeCalls(m)).toEqual(["50:-"]);
    const before = await numbers(page);
    await moreRows(page).click();
    await expect.poll(() => treeCalls(m)).toEqual(["50:-", "50:t50"]);
    // K-1900：「もっと見る」は流れる行の箱（.k-list-scroll）の中・表の後ろ（箱の下に固定しない）
    await expect(page.locator(".k-list-scroll > .k-list-table + .k-list-more")).toHaveCount(1);
    await expect(page.locator(".k-list-panel > .k-list-more")).toHaveCount(0);
    // K-1900：流れる行の箱の最後に余白（16px）がある（最後の行が箱の下の端にくっつかない）
    await expect(page.locator(".k-list-panel > .k-list-scroll")).toHaveCSS("padding-bottom", "16px");
    const reading = page.locator(".k-list-more button");
    await expectDisabled(reading);
    await reading.click({ force: true });
    await expect(rowsOf(page)).toHaveCount(50);
    hold.open();
    await expect(rowsOf(page)).toHaveCount(100);
    expect((await numbers(page)).slice(0, 50)).toEqual(before);
    await expect(count(page)).toHaveText("120 件中 100 件を表示");
    await moreRows(page).click();
    await expect(rowsOf(page)).toHaveCount(120);
    await expect(count(page)).toHaveText("120 件");
    await expect(page.locator(".k-list-more")).toHaveCount(0);
    await expect.poll(() => treeCalls(m)).toEqual(["50:-", "50:t50", "50:t100"]);
  });
}

test("K1675-UI-002 続きに、もう出ている行がもう 1 回来た（読む間に動いた行）：1 行だけにして新しい値を新しい所に出す。件数は続きの答えの新しい数に直る", async ({
  page,
}) => {
  const first = treeFor(singles(60, 1));
  const next = treeFor([item(3, { title: "動いた行の新しい題" }), ...singles(11, 51)]);
  await mockList(page, {
    list: (q) =>
      q.get("cursor") === null
        ? treePage(q, first)
        : ok(next.rows, { next_cursor: null, tree: { total: 61, context_total: 0 } }),
  });
  await open(page, ALL);
  await expect(count(page)).toHaveText("60 件中 50 件を表示");
  await moreRows(page).click();
  await expect(rowsOf(page)).toHaveCount(61);
  await expect(rowOf(page, "EG-103")).toHaveCount(1);
  await expect(rowOf(page, "EG-103")).toContainText("動いた行の新しい題");
  expect((await numbers(page))[49]).toBe("EG-103");
  await expect(count(page)).toHaveText("61 件");
});

test("K1675-UI-003 閉じた親の子ばかりの続き：子 300 件の親を閉じて「もっと見る」を押すと、見える行が増えるまで続けて読む（limit=100）。「子 300 件」は届いた数でなく全部の数", async ({
  page,
}) => {
  const tree = treeFor([...family(900, 300, 1), ...singles(5, 400)]);
  const m = await mockList(page, { list: (q) => treePage(q, tree) });
  await open(page, ALL);
  await expect(rowsOf(page)).toHaveCount(50);
  await expect(rowOf(page, "EG-1000").locator(".k-list-tree-kids")).toHaveText("子 300 件");
  await toggleOf(page, "EG-1000").click();
  await expect(rowsOf(page)).toHaveCount(1);
  await moreRows(page).click();
  await expect(rowsOf(page)).toHaveCount(6);
  expect(await numbers(page)).toEqual(["EG-1000", "EG-500", "EG-501", "EG-502", "EG-503", "EG-504"]);
  await expect(count(page)).toHaveText("306 件");
  await expect(toggleOf(page, "EG-1000")).toHaveAttribute("aria-expanded", "false");
  await expect(moreRows(page)).toHaveCount(0);
  await expect.poll(() => treeCalls(m)).toEqual(["50:-", "50:t50", "100:t100", "100:t200", "100:t300"]);
});

test("K1675-UI-004 続けて読むのは 1 回の押しで 10 回まで：子 2,000 件の親を閉じて押すと 10 回で止まり、「もっと見る」が残る（もう一度押すと続きから読む）", async ({
  page,
}) => {
  const tree = treeFor(family(5000, 2000, 1));
  const m = await mockList(page, { list: (q) => treePage(q, tree) });
  await open(page, ALL);
  await expect(rowsOf(page)).toHaveCount(50);
  await toggleOf(page, "EG-5100").click();
  await expect(rowsOf(page)).toHaveCount(1);
  await moreRows(page).click();
  await expect(count(page)).toHaveText("2,001 件中 1,000 件を表示");
  await expect(moreRows(page)).toBeEnabled();
  await expect.poll(() => treeCalls(m).length).toBe(11);
  await moreRows(page).click();
  await expect.poll(() => treeCalls(m)[11]).toBe("50:t1000");
});

test("K1675-UI-005 「すべて閉じる」の後に「もっと見る」：後から届いた親も閉じたまま（親の行だけが増える）。「すべて開く」で、届いている行が全部開く", async ({
  page,
}) => {
  // 親 1 件＋子 2 件の組が 30 組（90 行）。最初の 50 行は 16 組と、17 組目の親と子 1 件
  const tree = treeFor(Array.from({ length: 30 }, (_, k) => family(1000 + k, 2, 1 + k * 2)).flat());
  await mockList(page, { list: (q) => treePage(q, tree) });
  await open(page, ALL);
  await expect(rowsOf(page)).toHaveCount(50);
  await allBtn(page).click();
  await expect(rowsOf(page)).toHaveCount(17);
  await moreRows(page).click();
  await expect(rowsOf(page)).toHaveCount(30);
  await expect(table(page).locator('button[aria-expanded="true"]')).toHaveCount(0);
  await expect(count(page)).toHaveText("90 件");
  await expect(allBtn(page)).toHaveText("すべて開く");
  await allBtn(page).click();
  await expect(rowsOf(page)).toHaveCount(90);
});

test("K1675-UI-006 続きの鍵が読めない（409・E-LST-001）：鍵なしで最初の 50 行を読み直し、表の下に正本の文と「もっと見る」。押すと続きが読める", async ({
  page,
}) => {
  let broken = true;
  const tree = treeFor(singles(80, 1));
  const m = await mockList(page, {
    list: (q): Reply => {
      if (q.get("cursor") === null || !broken) return treePage(q, tree);
      broken = false;
      return { status: 409, body: { error: "conflict", code: "E-LST-001" } };
    },
  });
  await open(page, ALL);
  await expect(rowsOf(page)).toHaveCount(50);
  await moreRows(page).click();
  const note = page.locator('.k-list-more[role="alert"]');
  await expect(note).toContainText("一覧の続きを読めませんでした。最初から読み直してください");
  await expect(rowsOf(page)).toHaveCount(50);
  await expect.poll(() => treeCalls(m)).toEqual(["50:-", "50:t50", "50:-"]);
  await moreRows(page).click();
  await expect(rowsOf(page)).toHaveCount(80);
  await expect(note).toHaveCount(0);
});

test("K1675-UI-007 続きが送りすぎ（429・retry_after_sec=2）：出ている 50 行は残し、表の下に待つ秒の文と「もう一度」。その間は押せない（押しても口を呼ばない）。秒が過ぎて押すと続きが出る", async ({
  page,
}) => {
  let limited = true;
  const tree = treeFor(singles(80, 1));
  const m = await mockList(page, {
    list: (q) =>
      limited && q.get("cursor") !== null
        ? { status: 429, body: { error: "rate_limited", code: "RATE_LIMITED", retry_after_sec: 2 } }
        : treePage(q, tree),
  });
  await open(page, ALL);
  await expect(rowsOf(page)).toHaveCount(50);
  await moreRows(page).click();
  const fail = page.locator('.k-list-more[role="alert"]');
  await expect(fail).toContainText("2秒たってから");
  await expectDisabled(retry(page));
  await retry(page).click({ force: true });
  await expect.poll(() => treeCalls(m)).toEqual(["50:-", "50:t50"]);
  await expect(rowsOf(page)).toHaveCount(50);
  limited = false;
  await expect(retry(page)).toBeEnabled({ timeout: 15_000 });
  await retry(page).click();
  await expect(rowsOf(page)).toHaveCount(80);
  await expect(fail).toHaveCount(0);
});

test("K1675-UI-008 続きを読んだ後に言葉を替える・消す：どちらも 1 頁目（鍵なし・limit=50）から読み直し、50 行から出す（読み足した行を残さない）", async ({
  page,
}) => {
  const all = singles(120, 1);
  const m = await mockList(page, { list: (q) => listReply(q, q.get("q") ? all.slice(0, 70) : all) });
  await open(page, ALL);
  await moreRows(page).click();
  await expect(rowsOf(page)).toHaveCount(100);
  await search(page).fill("チケット");
  await expect(count(page)).toHaveText("70 件中 50 件を表示");
  await expect(rowsOf(page)).toHaveCount(50);
  await search(page).fill("");
  await expect(count(page)).toHaveText("120 件中 50 件を表示");
  await expect(rowsOf(page)).toHaveCount(50);
  await expect.poll(() => treeCalls(m)).toEqual(["50:-", "50:t50", "50:-", "50:-"]);
});

test("K1675-UI-009 続きまで読んだ一覧で窓から消す・元に戻す：150 行の分を limit=100 で 2 回読み直し、揃うまで前の行を残して 1 回で差し替える（途中の 100 行の形を見せない）。閉じていた親は閉じたまま", async ({
  page,
}) => {
  let gone = false;
  let hold = gate();
  hold.open();
  const rows = [...family(900, 2, 901), ...singles(177, 1)];
  const m = await mockList(page, {
    list: (q) => {
      const reply = () =>
        listReply(
          q,
          rows.filter((r) => !(gone && r.id === idOf(1))),
        );
      return q.get("cursor") === "t100" && q.get("limit") === "100" ? hold.wait.then(reply) : reply();
    },
  });
  await routeDelete(page, 1, { deleted: () => (gone = true), restored: () => (gone = false) });
  await open(page, ALL);
  await expect(rowsOf(page)).toHaveCount(50);
  await moreRows(page).click();
  await expect(rowsOf(page)).toHaveCount(100);
  await moreRows(page).click();
  await expect(rowsOf(page)).toHaveCount(150);
  await toggleOf(page, "EG-1000").click();
  await expect(rowsOf(page)).toHaveCount(148);
  const before = treeCalls(m).length;
  hold = gate();
  await deleteInPeek(page, "EG-101");
  await expect.poll(() => treeCalls(m).slice(before)).toEqual(["100:-", "100:t100"]);
  // 2 回目を待つ間は、前の行のまま（消した行もまだ在る）
  await expect(rowsOf(page)).toHaveCount(148);
  await expect(count(page)).toHaveText("180 件中 150 件を表示");
  hold.open();
  await expect(count(page)).toHaveText("179 件");
  await expect(rowOf(page, "EG-101")).toHaveCount(0);
  await expect(rowsOf(page)).toHaveCount(177);
  await expect(toggleOf(page, "EG-1000")).toHaveAttribute("aria-expanded", "false");
  await undoBtn(page).click();
  await expect(rowOf(page, "EG-101")).toHaveCount(1);
  await expect(count(page)).toHaveText("180 件");
  await expect(toggleOf(page, "EG-1000")).toHaveAttribute("aria-expanded", "false");
});

test("K1675-UI-010 窓で開いている行がまだ届いていない：?open= で開いても窓はそのまま開き、一覧は続きを勝手に読まない（印の付く行は無い）。「もっと見る」で届いたら、その行に印が付く", async ({
  page,
}) => {
  const rows = singles(80, 1);
  const tree = treeFor(rows);
  const m = await mockList(page, {
    list: (q) => (q.get("tree") === "true" ? treePage(q, tree) : ok(rows.filter((r) => r.number === q.get("q")))),
  });
  await open(page, `${ALL}&open=EG-170`);
  await expectPeek(page, "side");
  await expect(rowsOf(page)).toHaveCount(50);
  await expect(table(page).locator("tr[data-open]")).toHaveCount(0);
  await expect.poll(() => treeCalls(m)).toEqual(["50:-"]);
  await moreRows(page).dispatchEvent("click");
  await expect(rowsOf(page)).toHaveCount(80);
  await expect(rowOf(page, "EG-170")).toHaveAttribute("data-open", "true");
  await expectPeek(page, "side");
});

for (const w of [375, 1280] as const) {
  test(`K1675-UI-011 幅 ${w}：件数「2,000 件中 50 件を表示」と表の下の「もっと見る」を出しても頁は横にあふれない。「もっと見る」は画面の中・高さ 24px 以上。続きを読んだ後・失敗の行を出したときもあふれない`, async ({
    page,
  }) => {
    let broken = false;
    const tree = treeFor([...family(5000, 60, 3001), ...singles(1939, 1)]);
    await mockList(page, {
      list: (q) => (broken ? { status: 500, body: { error: "server_error", code: "INTERNAL" } } : treePage(q, tree)),
    });
    await open(page, SCOPED, w);
    await expect(rowsOf(page)).toHaveCount(50);
    await expect(count(page)).toBeVisible();
    await expect(count(page)).toHaveText("2,000 件中 50 件を表示");
    expect(await overflowX(page)).toBe(0);
    await moreRows(page).scrollIntoViewIfNeeded();
    const box = await moreRows(page).evaluate((e) => {
      const r = e.getBoundingClientRect();
      return { left: r.left, right: r.right, height: r.height };
    });
    expect(box.left).toBeGreaterThanOrEqual(0);
    expect(box.right).toBeLessThanOrEqual(w);
    expect(box.height).toBeGreaterThanOrEqual(24);
    await moreRows(page).click();
    await expect(rowsOf(page)).toHaveCount(100);
    expect(await overflowX(page)).toBe(0);
    broken = true;
    await moreRows(page).click();
    await expect(retry(page)).toBeVisible();
    expect(await overflowX(page)).toBe(0);
  });
}

test("K1675-UI-012 選ぶ印：続きがある一覧でも、まだ出していない行まで選んだように見せない（「すべて選ぶ」も行の印も押せず、付いていない）", async ({
  page,
}) => {
  const tree = treeFor(singles(80, 1));
  await mockList(page, { list: (q) => treePage(q, tree) });
  await open(page, ALL);
  await expect(rowsOf(page)).toHaveCount(50);
  const boxes = table(page).getByRole("checkbox");
  await expect(boxes).toHaveCount(51);
  await expect(table(page).locator("input[type=checkbox]:not(:disabled)")).toHaveCount(0);
  await expect(table(page).locator("input[type=checkbox]:checked")).toHaveCount(0);
});
