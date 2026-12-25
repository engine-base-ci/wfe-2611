// v1.0.7 K-1594 の画面の試験の続き（読みを止める・送りすぎ・前の行を残した読み直し・その行だけの読み直し・上限の先の親・窓で開いた薄い親・つまみの動き）。
//   本体は k1594-list-tree.spec.ts（木の形・開け閉め・幅）。口は一覧の listTickets を網の手前で差し替える（tests/k/list-mock.ts の mockList）。
//   固定の待ちは使わない（待つ秒は口の答えの retry_after_sec を短くして、押せるようになるのを待つ）。
//   テストはチケットを作る人が書き、実装する人は変えない
import { expect, test, type Locator, type Page, type Route } from "@playwright/test";
import { expectArrived } from "../_lib/arrive";
import { expectDisabled } from "../_lib/hydrated";
import { kPick } from "../_lib/kselect";
import { PLAIN, undoBtn } from "./delete-mock";
import { gate, idOf, item, mockList, ok, open, rowsOf, table, type ListMock, type Reply } from "./list-mock";
import { expectClosed, expectPeek, moreBtn } from "./peek-kit";

const ALL = "/tickets?view=all";
const CAP_COUNT = "2,000 件まで（続きは出していません）";
const BAD: Reply = { status: 500, body: { error: "server_error", code: "INTERNAL" } };

type Row = ReturnType<typeof item>;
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

/** ids の問い合わせ：頼まれた id のうち from に在る行だけ */
const idsReply = (q: URLSearchParams, from: Row[]): Reply => {
  const want = new Set((q.get("ids") ?? "").split(","));
  return ok(
    from.filter((r) => want.has(r.id)),
    { next_cursor: null },
  );
};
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
    list: (q) => (q.get("ids") !== null ? idsReply(q, FAMILY) : ok(pick(13, 21), { next_cursor: null })),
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

test("K1594-UI-021 上限で切れた先の親：絞り込みが何も無く 2,000 件で止めたとき、ids で読んだ親（EG-105）は普通の行（data-ctx なし・札なし・選ぶ印あり）で子の上に出る。件数は上限の一言のまま。言葉で絞ったときは、同じ親が薄い親（data-ctx・札・選ぶ印なし）になる", async ({
  page,
}) => {
  test.setTimeout(180_000);
  let n = 0;
  const parent = item(5, { title: "上限の先の親" });
  const m = await mockList(page, {
    list: (q) => {
      if (q.get("ids") !== null) return idsReply(q, [parent]);
      if (q.get("cursor") === null) n = 0;
      const from = n * 100;
      n += 1;
      const rows = Array.from({ length: 100 }, (_, k) =>
        item(1000 + from + k, from + k === 0 ? { parent_ticket_id: parent.id, depth: 2 } : {}),
      );
      return ok(rows, { next_cursor: `c${n}` });
    },
  });
  await open(page, ALL);
  await expect(rowsOf(page)).toHaveCount(2001, { timeout: 60_000 });
  await expect.poll(() => idsCalls(m).length).toBe(1);
  const top = rowOf(page, "EG-105");
  await expect(top).not.toHaveAttribute("data-ctx");
  await expect(top.locator(".k-list-tree-ctx")).toHaveCount(0);
  await expect(top.getByRole("checkbox")).toHaveCount(1);
  await expect(toggleOf(page, "EG-105")).toHaveAttribute("aria-expanded", "true");
  await expect(rowOf(page, "EG-1100")).toHaveAttribute("data-level", "2");
  await expect(table(page).locator("tr[data-ctx]")).toHaveCount(0);
  await expect(count(page)).toHaveText(CAP_COUNT);
  // 言葉で絞る（絞り込みがある）：同じ親は「絞り込みの外」の薄い親
  await search(page).fill("チケット");
  await expect(table(page).locator("tr[data-ctx]")).toHaveCount(1, { timeout: 60_000 });
  await expect(top).toHaveAttribute("data-ctx", "true");
  await expect(top.locator(".k-list-tree-ctx")).toHaveCount(1);
  await expect(top.getByRole("checkbox")).toHaveCount(0);
  await expect(count(page)).toContainText(CAP_COUNT);
});

/** 言葉「遅い」の読み：1 ページ目はすぐ・2 ページ目（c1）は門が開くまで待ち、続き（c2）があると答える。古い読みが止まっていれば c2 は呼ばれない */
function slowMock(hold: { wait: Promise<void> }) {
  return (q: URLSearchParams): Reply | Promise<Reply> => {
    if (q.get("ids") !== null) return idsReply(q, FAMILY);
    if (q.get("limit") === "50") return ok(pick(40, 30), { next_cursor: null });
    if (q.get("q") === "速い" || q.get("sort") === "due_on") return ok(pick(21), { next_cursor: null });
    if (q.get("q") !== "遅い") return ok(FAMILY, { next_cursor: null });
    if (q.get("cursor") === "c1") return hold.wait.then(() => ok(pick(4), { next_cursor: "c2" }));
    if (q.get("cursor") === "c2") return ok(pick(6), { next_cursor: null });
    return ok(pick(13, 40), { next_cursor: "c1" });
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
  test(`K1594-UI-022 読みの途中で${name}：前の読み（2 ページ目を待っている）は止まり、後から届いても画面を替えない（続きの口 c2 も ids も呼ばない）。出るのは後の読みの答えだけ`, async ({
    page,
  }) => {
    const hold = gate();
    const m = await mockList(page, { list: slowMock(hold) });
    await open(page, ALL);
    await expect(rowsOf(page)).toHaveCount(8);
    await search(page).fill("遅い");
    await expect.poll(() => calledC(m, "c1")).toBe(true);
    // 待っている間は前の行を残す（薄くするだけ）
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
  });
}

test("K1594-UI-023 送りすぎ（429）：一覧の口が 429（retry_after_sec=2）を返すと、正本の待つ文に秒（2秒）を入れて出し、その間「もう一度」は押せない（押しても口を呼ばない）。秒が過ぎると押せて、読み直して木が出る", async ({
  page,
}) => {
  let limited = true;
  const m = await mockList(page, {
    list: (q) => {
      if (q.get("ids") !== null) return idsReply(q, FAMILY);
      return limited
        ? { status: 429, body: { error: "rate_limited", code: "RATE_LIMITED", retry_after_sec: 2 } }
        : ok(FAMILY, { next_cursor: null });
    },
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

test("K1594-UI-024 前の行を残した読み直しが途中で失敗：言葉を替えた読みの 2 ページ目が失敗しても、一覧をエラーに替えず前の行（8 行）を残し、表の箱の中に知らせ（role=alert・読み込めませんでした）と「もう一度」。送りすぎ（429）なら待つ秒を出し、その間は押せない。「もう一度」で最初から読み直す", async ({
  page,
}) => {
  let mode: "bad" | "limited" | "ok" = "bad";
  const m = await mockList(page, {
    list: (q) => {
      if (q.get("ids") !== null) return idsReply(q, FAMILY);
      if (!q.get("q")) return ok(FAMILY, { next_cursor: null });
      if (q.get("cursor") !== "c1") return ok(pick(13, 40), { next_cursor: mode === "ok" ? null : "c1" });
      return mode === "limited"
        ? { status: 429, body: { error: "rate_limited", code: "RATE_LIMITED", retry_after_sec: 2 } }
        : BAD;
    },
  });
  await open(page, ALL);
  await expect(rowsOf(page)).toHaveCount(8);
  await search(page).fill("比較");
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
  await expect.poll(() => numbers(page)).toEqual(["EG-100", "EG-104", "EG-113", "EG-140"]);
  await expect.poll(() => m.listCalls.slice(before)[0]?.get("cursor") ?? null).toBeNull();
});

/** 窓から消す口（消す前の下見・DELETE）と元に戻す口（POST restore）を i の行に差し替える（k1415-peek-more.spec.ts と同じ形） */
async function routeDelete(page: Page, i: number, on: { deleted: () => void; restored: () => void }): Promise<void> {
  const json = (status: number, data: unknown) => ({
    status,
    contentType: "application/json",
    body: JSON.stringify({ data, meta: {} }),
  });
  await page.route(new RegExp(`/api/v1/tickets/${idOf(i)}/delete-preview$`), (route: Route) =>
    route.fulfill(json(200, PLAIN)),
  );
  await page.route(new RegExp(`/api/v1/tickets/${idOf(i)}/restore$`), (route: Route) => {
    if (route.request().method() !== "POST") return route.fallback();
    on.restored();
    return route.fulfill(json(201, { id: idOf(i), restored_count: 1 }));
  });
  await page.route(new RegExp(`/api/v1/tickets/${idOf(i)}(\\?.*)?$`), (route: Route) => {
    if (route.request().method() !== "DELETE") return route.fallback();
    on.deleted();
    return route.fulfill(
      json(200, {
        id: idOf(i),
        deleted_count: 1,
        withdrawn_approvals: 0,
        stopped_runs: 0,
        restorable_until: "2026-12-31T00:00:00Z",
      }),
    );
  });
}

test("K1594-UI-025 窓から消す・元に戻す：木の一覧は全部を読み直さず、その行だけを ids の口 1 回で読み直す（ids の無い口は呼ばない）。消すと行が消えて親の「子 N」が減り、元に戻すと同じ親の下に戻る。閉じていた親は閉じたまま", async ({
  page,
}) => {
  let gone = false;
  const m = await mockList(page, {
    list: (q) => {
      const now = FAMILY.filter((r) => !(gone && r.id === idOf(15)));
      return q.get("ids") !== null ? idsReply(q, now) : ok(now, { next_cursor: null });
    },
  });
  await routeDelete(page, 15, { deleted: () => (gone = true), restored: () => (gone = false) });
  await open(page, ALL);
  await expect(rowsOf(page)).toHaveCount(8);
  await toggleOf(page, "EG-106").click();
  await expect(rowsOf(page)).toHaveCount(7);
  await titleLink(page, "EG-115").click();
  await expectPeek(page, "side");
  const before = m.listCalls.length;
  await moreBtn(page).click();
  await page.getByRole("menuitem", { name: "消す", exact: true }).click();
  const dlg = page.getByRole("dialog", { name: "このチケットを消しますか", exact: true });
  await expect(dlg).toBeVisible();
  await dlg.getByRole("button", { name: "消す", exact: true }).click();
  await expectClosed(page);
  await expect(page.getByText("EG-115 を消しました")).toBeVisible();
  await expect(rowOf(page, "EG-115")).toHaveCount(0);
  expect(await numbers(page)).toEqual(["EG-100", "EG-104", "EG-113", "EG-106", "EG-140", "EG-130"]);
  await expect(rowOf(page, "EG-104").locator(".k-list-tree-kids")).toHaveText("子 1 件");
  await expect(count(page)).toHaveText("7 件");
  const asked = (from: number) => m.listCalls.slice(from).map((q) => [q.get("ids"), q.get("view"), q.get("cursor")]);
  await expect.poll(() => asked(before)).toEqual([[idOf(15), "all", null]]);
  // 元に戻す：同じく ids の口 1 回。同じ親の下（3 段目）に戻る
  await undoBtn(page).click();
  await expect(page.getByText("EG-115 を元に戻しました")).toBeVisible();
  await expect(rowOf(page, "EG-115")).toHaveCount(1);
  await expect(rowOf(page, "EG-115")).toHaveAttribute("data-level", "3");
  await expect(rowOf(page, "EG-104").locator(".k-list-tree-kids")).toHaveText("子 2 件");
  await expect(count(page)).toHaveText("8 件");
  expect([...(await numbers(page))].sort()).toEqual(
    ["EG-100", "EG-104", "EG-113", "EG-115", "EG-106", "EG-140", "EG-130"].sort(),
  );
  await expect.poll(() => asked(before + 1)).toEqual([[idOf(15), "all", null]]);
  // 閉じていた親（EG-106）は閉じたまま
  await expect(toggleOf(page, "EG-106")).toHaveAttribute("aria-expanded", "false");
  await expectClosed(page);
});

test("K1594-UI-026 つまみの矢印の動き：開け閉めで矢印が回る（transform の 0.12 秒の動き）。動きを減らす設定（prefers-reduced-motion: reduce）では動きを止め、向きだけ替わる", async ({
  page,
}) => {
  await mockList(page, {
    list: (q) => (q.get("ids") !== null ? idsReply(q, FAMILY) : ok(FAMILY, { next_cursor: null })),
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
