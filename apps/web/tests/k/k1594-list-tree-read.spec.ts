// v1.0.7 K-1594 の画面の試験の続き（読みを止める・送りすぎ・窓から消した後の読み直しとその失敗・2,000 件を超える中の親・窓で開いた薄い親・つまみの動き）。
//   本体は k1594-list-tree.spec.ts（木の形・開け閉め・幅）。口は一覧の listTickets を網の手前で差し替える（tests/k/list-mock.ts の mockList・木の答えは tests/k/tree-mock.ts）。
//   固定の待ちは使わない（待つ秒は口の答えの retry_after_sec を短くして、押せるようになるのを待つ）。
//   テストはチケットを作る人が書き、実装する人は変えない
import { expect, test, type Locator, type Page } from "@playwright/test";
import { expectArrived } from "../_lib/arrive";
import { expectDisabled } from "../_lib/hydrated";
import { kPick } from "../_lib/kselect";
import { undoBtn } from "./delete-mock";
import { gate, idOf, item, mockList, ok, open, rowsOf, table, type ListMock, type Reply } from "./list-mock";
import { expectClosed, expectPeek } from "./peek-kit";
import { deleteInPeek, listReply, routeDelete, treeWhole, type Row } from "./tree-mock";

const ALL = "/tickets?view=all";
const BAD: Reply = { status: 500, body: { error: "server_error", code: "INTERNAL" } };

const t = (i: number, title: string, parent?: number): Row =>
  item(i, { title, parent_ticket_id: parent === undefined ? null : idOf(parent), depth: parent === undefined ? 1 : 2 });
// k1594-list-tree.spec.ts と同じ顔ぶれ（EG-100 → EG-104 → EG-113・EG-115／EG-100 → EG-106 → EG-121／親子の無い EG-140・EG-130）
const FAMILY: Row[] = [
  t(13, "比較表のデザインを作る", 4),
  t(40, "社内勉強会の資料を作る"),
  t(15, "料金ページを公開前に確認する", 4),
  t(4, "料金ページを作り直す", 0),
  t(21, "請求書の新しい欄を決める", 6),
  t(0, "新料金プランの公開"),
  t(6, "請求書の様式を決める", 0),
  t(30, "問い合わせ窓口の案内"),
];
const byId = new Map(FAMILY.map((r) => [r.id, r]));
const pick = (...n: number[]): Row[] => n.map((i) => byId.get(idOf(i))!);
const TREE_ORDER = ["EG-100", "EG-104", "EG-113", "EG-115", "EG-106", "EG-121", "EG-140", "EG-130"];

const numbers = (page: Page) => rowsOf(page).locator(".k-list-number").allInnerTexts();
const rowOf = (page: Page, number: string): Locator =>
  rowsOf(page).filter({ has: page.locator(".k-list-number", { hasText: new RegExp(`^${number}$`) }) });
const toggleOf = (page: Page, number: string): Locator =>
  rowOf(page, number).getByRole("button", { name: new RegExp(`^${number} の子 \\d+ 件を(閉じる|開く)$`) });
const titleLink = (page: Page, number: string): Locator =>
  rowOf(page, number).locator(".k-list-title-cell .k-list-link");
const tools = (page: Page): Locator => page.locator('[aria-label="一覧の道具"]');
const count = (page: Page): Locator => tools(page).locator("[data-value]");
const search = (page: Page): Locator => page.getByRole("searchbox", { name: "題名か番号で絞る" });
const retryBtn = (page: Page): Locator => page.getByRole("button", { name: "もう一度", exact: true });
const idsCalls = (m: ListMock) => m.listCalls.filter((q) => q.get("ids") !== null);
const settings = async (page: Page): Promise<Locator> => {
  await tools(page).getByRole("button", { name: "表示設定" }).click();
  const dlg = page.getByRole("dialog", { name: "一覧の見え方", exact: true });
  await expect(dlg).toBeVisible();
  return dlg;
};

test("K1594-UI-020 窓で開いた薄い親：絞り込みの外の親（EG-104）を窓で開くと、その行に印（data-open）が付く。閉じた親（EG-100）の下にあるとき、戻る・進むで窓が開くと EG-100 が開いて行が見える", async ({
  page,
}) => {
  await mockList(page, {
    list: (q) => listReply(q, pick(13, 21), FAMILY),
  });
  await open(page, ALL);
  await expect(rowsOf(page)).toHaveCount(5);
  await titleLink(page, "EG-104").click();
  await expectPeek(page, "side");
  await expectArrived(page, (u) => u.searchParams.get("open") === "EG-104");
  await expect(rowOf(page, "EG-104")).toHaveAttribute("data-ctx", "true");
  await expect(rowOf(page, "EG-104")).toHaveAttribute("data-open", "true");
  await expect(table(page).locator("tr[data-open]")).toHaveCount(1);
  await page.goBack();
  await expectClosed(page);
  await expect(table(page).locator("tr[data-open]")).toHaveCount(0);
  await toggleOf(page, "EG-100").click();
  expect(await numbers(page)).toEqual(["EG-100"]);
  await page.goForward();
  await expectPeek(page, "side");
  await expect(toggleOf(page, "EG-100")).toHaveAttribute("aria-expanded", "true");
  await expect(rowOf(page, "EG-104")).toHaveAttribute("data-open", "true");
  expect(await numbers(page)).toEqual(["EG-100", "EG-104", "EG-113", "EG-106", "EG-121"]);
});

test("K1594-UI-021 2,000 件を超える中の親：上限で切らないので、並びの一番後の親（EG-105）も、先に来る子の上に普通の行（data-ctx なし・札なし・選ぶ印あり）で最初の 50 行に出る。件数は「2,001 件中 50 件を表示」。言葉で絞って親だけが合わないときは、同じ親が薄い親（data-ctx・札・選ぶ印なし）になる。ids は呼ばない", async ({
  page,
}) => {
  const parent = item(5, { title: "並びの一番後の親" });
  const rows = Array.from({ length: 2000 }, (_, k) =>
    item(1000 + k, k === 0 ? { parent_ticket_id: parent.id, depth: 2 } : {}),
  );
  const all = [...rows, parent];
  const m = await mockList(page, { list: (q) => listReply(q, q.get("q") ? rows : all, all) });
  await open(page, ALL);
  await expect(rowsOf(page)).toHaveCount(50);
  const top = rowOf(page, "EG-105");
  await expect(top).not.toHaveAttribute("data-ctx");
  await expect(top.locator(".k-list-tree-ctx")).toHaveCount(0);
  await expect(top.getByRole("checkbox")).toHaveCount(1);
  await expect(toggleOf(page, "EG-105")).toHaveAttribute("aria-expanded", "true");
  await expect(rowOf(page, "EG-1100")).toHaveAttribute("data-level", "2");
  await expect(table(page).locator("tr[data-ctx]")).toHaveCount(0);
  await expect(count(page)).toHaveText("2,001 件中 50 件を表示");
  // 言葉で絞る（絞り込みがある）：同じ親は「絞り込みの外」の薄い親
  await search(page).fill("チケット");
  await expect(table(page).locator("tr[data-ctx]")).toHaveCount(1);
  await expect(top).toHaveAttribute("data-ctx", "true");
  await expect(top.locator(".k-list-tree-ctx")).toHaveCount(1);
  await expect(top.getByRole("checkbox")).toHaveCount(0);
  await expect(count(page)).toHaveText("2,000 件中 49 件を表示（ほかに絞り込みの外の親 1 件）");
  expect(idsCalls(m)).toHaveLength(0);
});

/** はじめの一覧は続きがある形（c1）。続き c1 は門が開くまで待ち、もう出ている行だけと次の鍵 c2 を答える（見える行が増えないので、古い読みが生きていれば c2 も呼ぶ） */
function slowMock(hold: { wait: Promise<void> }) {
  return (q: URLSearchParams): Reply | Promise<Reply> => {
    if (q.get("tree") !== "true") return ok(pick(40, 30), { next_cursor: null });
    if (q.get("q") === "速い" || q.get("sort") === "due_on") return treeWhole(pick(21), FAMILY);
    if (q.get("cursor") === "c1") return hold.wait.then(() => treeWhole(FAMILY, FAMILY, "c2"));
    if (q.get("cursor") === "c2") return treeWhole(pick(6), FAMILY);
    return treeWhole(FAMILY, FAMILY, "c1");
  };
}
const calledC = (m: ListMock, c: string) => m.listCalls.some((q) => q.get("cursor") === c);
/** 画面から一覧の口をもう 1 回呼び、答えを読み終えて描き直しが 2 回済むまで待つ（固定の待ちの代わりの区切り） */
const roundTrip = (page: Page): Promise<void> =>
  page.evaluate(async () => {
    const seen = performance.getEntriesByType("resource").find((e) => e.name.includes("/api/v1/tickets?"));
    if (!seen) throw new Error("一覧の口を呼んだ記録が無い");
    const u = new URL(seen.name);
    await fetch(`${u.origin}${u.pathname}?view=all&limit=1&marker=1`).then((r) => r.text());
    await new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())));
  });

for (const [name, change, after] of [
  [
    "言葉を替える",
    async (page: Page) => search(page).fill("速い"),
    async (page: Page) => expect.poll(() => numbers(page)).toEqual(["EG-100", "EG-106", "EG-121"]),
  ],
  [
    "並べ方を替える",
    async (page: Page) =>
      kPick(page, (await settings(page)).getByRole("combobox", { name: "並べ方", exact: true }), "期限の近い順"),
    async (page: Page) => expect.poll(() => numbers(page)).toEqual(["EG-100", "EG-106", "EG-121"]),
  ],
  [
    "まとめるを「なし」に替える",
    async (page: Page) =>
      (await settings(page))
        .getByRole("group", { name: "まとめる", exact: true })
        .getByRole("button", { name: "なし", exact: true })
        .click(),
    async (page: Page) => {
      await expect(table(page)).not.toHaveAttribute("data-tree");
      await expect.poll(() => numbers(page)).toEqual(["EG-140", "EG-130"]);
    },
  ],
] as const) {
  test(`K1594-UI-022 読みの途中で${name}：前の読み（「もっと見る」の続きを待っている）は止まり、後から届いても画面を替えない（その先の口 c2 も ids も呼ばない）。出るのは後の読みの答えだけ`, async ({
    page,
  }) => {
    const hold = gate();
    const m = await mockList(page, { list: slowMock(hold) });
    await open(page, ALL);
    await expect(rowsOf(page)).toHaveCount(8);
    await page.getByRole("button", { name: "もっと見る" }).click();
    await expect.poll(() => calledC(m, "c1")).toBe(true);
    // 待っている間も前の行は出たまま
    await expect(rowsOf(page)).toHaveCount(8);
    await change(page);
    await after(page);
    const settled = m.listCalls.length;
    hold.open();
    // 門を開けた後に、同じ口を画面から 1 回呼んで答えを待つ（前の読みが生きていれば、その間に続き c2 を呼ぶ）。
    //   それでも前の読みの続きが 1 回も走っていないこと・画面が後の読みの答えのままなことを見る
    await roundTrip(page);
    await after(page);
    await expect.poll(() => calledC(m, "c2")).toBe(false);
    await expect.poll(() => m.listCalls.length).toBe(settled + 1);
    await expect(page.locator('.k-state[data-state="error"]')).toHaveCount(0);
    await expect(page.locator(".k-list-tree-fail")).toHaveCount(0);
    await expect(page.locator('.k-list-more[role="alert"]')).toHaveCount(0);
    expect(idsCalls(m)).toHaveLength(0);
  });
}

test("K1594-UI-023 送りすぎ（429）：一覧の口が 429（retry_after_sec=2）を返すと、正本の待つ文に秒（2秒）を入れて出し、その間「もう一度」は押せない（押しても口を呼ばない）。秒が過ぎると押せて、読み直して木が出る", async ({
  page,
}) => {
  let limited = true;
  const m = await mockList(page, {
    list: (q) =>
      limited
        ? { status: 429, body: { error: "rate_limited", code: "RATE_LIMITED", retry_after_sec: 2 } }
        : listReply(q, FAMILY),
  });
  await open(page, ALL);
  const state = page.locator('.k-state[data-state="error"][data-wait="2"]');
  await expect(state).toBeVisible();
  await expect(state).toContainText("2秒たってから");
  await expectDisabled(retryBtn(page));
  const before = m.listCalls.length;
  await retryBtn(page).click({ force: true });
  await expect.poll(() => m.listCalls.length).toBe(before);
  // 言葉の欄は出したまま
  await expect(search(page)).toBeVisible();
  limited = false;
  await expect(retryBtn(page)).toBeEnabled({ timeout: 15_000 });
  await expect.poll(() => m.listCalls.length).toBe(before);
  await retryBtn(page).click();
  await expect(rowsOf(page)).toHaveCount(8);
  expect(await numbers(page)).toEqual(TREE_ORDER);
});

test("K1594-UI-024 前の行を残した読み直しの失敗：窓から消した後の読み直しが失敗しても、一覧をエラーに替えず前の行（8 行）を残し、表の箱の中に知らせ（role=alert・読み込めませんでした）と「もう一度」。送りすぎ（429）なら待つ秒を出し、その間は押せない。「もう一度」で 1 頁目から読み直し、消した行が消える", async ({
  page,
}) => {
  let mode: "bad" | "limited" | "ok" = "ok";
  let gone = false;
  const m = await mockList(page, {
    list: (q) => {
      if (mode === "bad") return BAD;
      if (mode === "limited")
        return { status: 429, body: { error: "rate_limited", code: "RATE_LIMITED", retry_after_sec: 2 } };
      return listReply(
        q,
        FAMILY.filter((r) => !(gone && r.id === idOf(15))),
      );
    },
  });
  await routeDelete(page, 15, {
    deleted: () => {
      gone = true;
      mode = "bad";
    },
    restored: () => (gone = false),
  });
  await open(page, ALL);
  await expect(rowsOf(page)).toHaveCount(8);
  await deleteInPeek(page, "EG-115");
  const note = page.locator(".k-list-panel .k-list-tree-fail[role='alert']");
  await expect(note).toBeVisible();
  await expect(note).toContainText("読み込めませんでした");
  await expect(page.locator('.k-state[data-state="error"]')).toHaveCount(0);
  await expect(rowsOf(page)).toHaveCount(8);
  expect(await numbers(page)).toEqual(TREE_ORDER);
  // 薄くした印（読み直し中）は外れている
  await expect(page.locator(".k-list-scroll")).not.toHaveAttribute("data-stale");
  await expect(note.getByRole("button", { name: "もう一度", exact: true })).toBeEnabled();
  // もう一度 → 今度は送りすぎ：待つ秒を出し、その間は押せない
  mode = "limited";
  await note.getByRole("button", { name: "もう一度", exact: true }).click();
  await expect(note).toContainText("2秒たってから");
  await expectDisabled(note.getByRole("button", { name: "もう一度", exact: true }));
  await expect(rowsOf(page)).toHaveCount(8);
  mode = "ok";
  const before = m.listCalls.length;
  await expect(note.getByRole("button", { name: "もう一度", exact: true })).toBeEnabled({ timeout: 15_000 });
  await note.getByRole("button", { name: "もう一度", exact: true }).click();
  await expect(note).toHaveCount(0);
  await expect.poll(() => numbers(page)).toEqual(TREE_ORDER.filter((n) => n !== "EG-115"));
  await expect.poll(() => m.listCalls.slice(before).map((q) => q.get("cursor"))).toEqual([null]);
});

test("K1594-UI-025 窓から消す・元に戻す：木の一覧は手元にあった行数の分を 1 頁目から読み直して（tree=true・limit=100・ids は付けない・8 行なら口 1 回）差し替える。消すと行が消えて親の「子 N」が減り、元に戻すと同じ親の下の同じ位置に戻る。閉じていた親は閉じたまま", async ({
  page,
}) => {
  let gone = false;
  const m = await mockList(page, {
    list: (q) =>
      listReply(
        q,
        FAMILY.filter((r) => !(gone && r.id === idOf(15))),
      ),
  });
  await routeDelete(page, 15, { deleted: () => (gone = true), restored: () => (gone = false) });
  await open(page, ALL);
  await expect(rowsOf(page)).toHaveCount(8);
  await toggleOf(page, "EG-106").click();
  await expect(rowsOf(page)).toHaveCount(7);
  const before = m.listCalls.length;
  await deleteInPeek(page, "EG-115");
  await expect(rowOf(page, "EG-115")).toHaveCount(0);
  expect(await numbers(page)).toEqual(["EG-100", "EG-104", "EG-113", "EG-106", "EG-140", "EG-130"]);
  await expect(rowOf(page, "EG-104").locator(".k-list-tree-kids")).toHaveText("子 1 件");
  await expect(count(page)).toHaveText("7 件");
  const asked = (from: number) =>
    m.listCalls.slice(from).map((q) => ["view", "tree", "limit", "cursor", "ids"].map((k) => q.get(k)));
  await expect.poll(() => asked(before)).toEqual([["all", "true", "100", null, null]]);
  // 元に戻す：同じ読み直しを 1 回。同じ親の下（3 段目）の同じ位置に戻る
  await undoBtn(page).click();
  await expect(page.getByText("EG-115 を元に戻しました")).toBeVisible();
  await expect(rowOf(page, "EG-115")).toHaveCount(1);
  await expect(rowOf(page, "EG-115")).toHaveAttribute("data-level", "3");
  await expect(rowOf(page, "EG-104").locator(".k-list-tree-kids")).toHaveText("子 2 件");
  await expect(count(page)).toHaveText("8 件");
  expect(await numbers(page)).toEqual(TREE_ORDER.filter((n) => n !== "EG-121"));
  await expect.poll(() => asked(before + 1)).toEqual([["all", "true", "100", null, null]]);
  // 閉じていた親（EG-106）は閉じたまま
  await expect(toggleOf(page, "EG-106")).toHaveAttribute("aria-expanded", "false");
  await expectClosed(page);
});

test("K1594-UI-026 つまみの矢印の動き：開け閉めで矢印が回る（transform の 0.12 秒の動き）。動きを減らす設定（prefers-reduced-motion: reduce）では動きを止め、向きだけ替わる", async ({
  page,
}) => {
  await mockList(page, {
    list: (q) => listReply(q, FAMILY),
  });
  await open(page, ALL);
  await expect(rowsOf(page)).toHaveCount(8);
  const motion = () =>
    toggleOf(page, "EG-100")
      .locator("svg")
      .evaluate((e) => {
        const s = getComputedStyle(e);
        return { prop: s.transitionProperty, sec: parseFloat(s.transitionDuration), turned: s.transform !== "none" };
      });
  expect(await motion()).toEqual({ prop: "transform", sec: 0.12, turned: true });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const still = await motion();
  expect(still.prop === "none" || still.sec === 0).toBe(true);
  expect(still.turned).toBe(true);
  await toggleOf(page, "EG-100").click();
  await expect(toggleOf(page, "EG-100")).toHaveAttribute("aria-expanded", "false");
  expect((await motion()).turned).toBe(false);
});
