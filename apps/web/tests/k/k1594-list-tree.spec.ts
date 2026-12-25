// v1.0.7 K-1594「チケットの一覧で親の下に子と孫を段で並べ、開け閉めできるようにする」の画面の試験（実 Chrome・実装より先に積む）。
//   下絵：.ticket-flow の外の下絵 tickets-list-tree（案 A：題名の列で下げる）。正のモック：/dev/mock/f7/f7-list-tree。
//   口は一覧の listTickets だけ：行は view=all・limit=100 を next_cursor が無くなるまで・2,000 件で止める。
//   絞り込みの外の親は ids（uuid をコンマで・K-1592 の欄）で読む（言葉・scope_id・帯の欄は付けない）。「まとめる＝なし」は前の limit=50 と「もっと見る」。
//   網の手前で差し替える（tests/k/list-mock.ts の mockList）。固定の待ちは使わない。
//   テストはチケットを作る人が書き、実装する人は変えない
import { expect, test, type Locator, type Page } from "@playwright/test";
import { expectArrived } from "../_lib/arrive";
import { kPick } from "../_lib/kselect";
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
  views,
  type ListMock,
} from "./list-mock";
import { closeBtn, expectClosed, expectPeek } from "./peek-kit";

const ALL = "/tickets?view=all";
const SCOPED = `/tickets?scope=${SALES}`;
const GROUP_KEY = "kaname.ticket-list.group";
const CAP_NOTE = "多いため最初の 2,000 件だけ出しています。帯で絞ってください";
const CTX_HINT = "絞り込みの外の親。条件に合う子があるので出しています";
const MEASURE = "kaname:list-tree-read";

type Row = ReturnType<typeof item>;
const t = (i: number, title: string, parent?: number): Row =>
  item(i, { title, parent_ticket_id: parent === undefined ? null : idOf(parent), depth: parent === undefined ? 1 : 2 });
// 新料金プランの公開（EG-100）→ 料金ページを作り直す（EG-104）→ 比較表（EG-113）・公開前の確認（EG-115）
//                          → 請求書の様式を決める（EG-106）→ 請求書の新しい欄を決める（EG-121）。ほかは親子の無い 2 件。
// 並びは口の答えの順（更新が新しい順）：子が親より先に来る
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
/** 親子の木のときの全部開いた並び */
const TREE_ORDER = ["EG-100", "EG-104", "EG-113", "EG-115", "EG-106", "EG-121", "EG-140", "EG-130"];

/** 口の差し替え：ids の問い合わせは見える行（visible）から頼まれた id だけ・ほかは rows(q) */
async function setup(page: Page, o: { rows?: (q: URLSearchParams) => Row[]; visible?: Row[] } = {}): Promise<ListMock> {
  const visible = o.visible ?? FAMILY;
  return mockList(page, {
    list: (q) => {
      const ids = q.get("ids");
      if (ids !== null) {
        const want = new Set(ids.split(","));
        return ok(
          visible.filter((r) => want.has(r.id)),
          { next_cursor: null },
        );
      }
      return ok(o.rows ? o.rows(q) : FAMILY, { next_cursor: null });
    },
  });
}
const numbers = (page: Page) => rowsOf(page).locator(".k-list-number").allInnerTexts();
const rowOf = (page: Page, number: string): Locator =>
  rowsOf(page).filter({ has: page.locator(".k-list-number", { hasText: new RegExp(`^${number}$`) }) });
const toggleOf = (page: Page, number: string): Locator =>
  rowOf(page, number).getByRole("button", { name: new RegExp(`^${number} の子 \\d+ 件を(閉じる|開く)$`) });
const tools = (page: Page): Locator => page.locator('[aria-label="一覧の道具"]');
const count = (page: Page): Locator => tools(page).locator("[data-value]");
const allBtn = (page: Page): Locator => tools(page).getByRole("button", { name: /^すべて(閉じる|開く)$/ });
const idsCalls = (m: ListMock) => m.listCalls.filter((q) => q.get("ids") !== null);
const rowCalls = (m: ListMock) => m.listCalls.filter((q) => q.get("ids") === null);
const settings = async (page: Page): Promise<Locator> => {
  await tools(page).getByRole("button", { name: "表示設定" }).click();
  const dlg = page.getByRole("dialog", { name: "一覧の見え方", exact: true });
  await expect(dlg).toBeVisible();
  return dlg;
};
const groupBtn = (dlg: Locator, name: string): Locator =>
  dlg.getByRole("group", { name: "まとめる", exact: true }).getByRole("button", { name, exact: true });

for (const path of [ALL, SCOPED]) {
  test(`K1594-UI-001 ${path} 絞り込みなし：親 → 子 → 孫の段で並ぶ（子が先に来る親は上）。行に段（data-level 1〜3・字下げ data-depth 0〜2）・親の題名の列につまみ（aria-expanded=true・aria-controls は最初の子の行の id 1 つ）と「子 N」。2・3 段目の行は読み上げに「2 段目」「3 段目」（sr-only）。件数は「8 件」。口は limit=100 の 1 回で ids は呼ばない。表は table のまま`, async ({
    page,
  }) => {
    const m = await setup(page);
    await open(page, path);
    await expect(rowsOf(page)).toHaveCount(8);
    expect(await numbers(page)).toEqual(TREE_ORDER);
    await expect(table(page)).toHaveAttribute("data-tree", "");
    expect(await table(page).evaluate((e) => e.tagName)).toBe("TABLE");
    await expect(page.locator('[role="treegrid"], [role="tree"]')).toHaveCount(0);
    const levels = await rowsOf(page).evaluateAll((els) =>
      els.map((e) => `${e.getAttribute("data-level")}/${e.getAttribute("data-depth")}`),
    );
    expect(levels).toEqual(["1/0", "2/1", "3/2", "3/2", "2/1", "3/2", "1/0", "1/0"]);
    // つまみは子のある行だけ（EG-100・EG-104・EG-106）
    await expect(table(page).locator("button[aria-expanded]")).toHaveCount(3);
    for (const [number, kids] of [
      ["EG-100", ["EG-104", "EG-106"]],
      ["EG-104", ["EG-113", "EG-115"]],
      ["EG-106", ["EG-121"]],
    ] as const) {
      const tg = toggleOf(page, number);
      await expect(tg, number).toHaveAttribute("aria-expanded", "true");
      await expect(tg, number).toHaveAccessibleName(`${number} の子 ${kids.length} 件を閉じる`);
      // aria-controls は最初の子の行 1 つだけ（子の数だけ id を並べない）
      const first = await rowOf(page, kids[0]).getAttribute("id");
      expect(first, number).toBeTruthy();
      await expect(tg, number).toHaveAttribute("aria-controls", first!);
      await expect(rowOf(page, number).locator(".k-list-tree-kids"), number).toHaveText(`子 ${kids.length} 件`);
    }
    await expect(rowOf(page, "EG-140").locator(".k-list-tree-kids")).toHaveCount(0);
    // 段の読み上げ：2・3 段目だけ（1 段目には付けない。字は題名のリンクの前）
    const levelOf = (n: string) => rowOf(page, n).locator(".k-list-tree-line > .sr-only");
    await expect(levelOf("EG-104")).toHaveText("2 段目");
    await expect(levelOf("EG-113")).toHaveText("3 段目");
    await expect(levelOf("EG-100")).toHaveCount(0);
    await expect(levelOf("EG-140")).toHaveCount(0);
    await expect(count(page)).toHaveText("8 件");
    await expect(table(page).locator("tr[data-ctx]")).toHaveCount(0);
    // 選ぶ印は行ごとに 1 つ（8 行）。表の頭の「すべて選ぶ」は別に 1 つ
    await expect(rowsOf(page).getByRole("checkbox")).toHaveCount(8);
    await expect(table(page).locator("thead").getByRole("checkbox")).toHaveCount(1);
    await expect(page.getByRole("button", { name: "もっと見る" })).toHaveCount(0);
    await expect(allBtn(page)).toHaveText("すべて閉じる");
    await expect
      .poll(() => rowCalls(m).map((q) => [q.get("view"), q.get("limit"), q.get("cursor"), q.get("scope_id")]))
      .toEqual([["all", "100", null, path === SCOPED ? SALES : null]]);
    expect(idsCalls(m)).toHaveLength(0);
  });
}

test("K1594-UI-002 つまみを押して開け閉め：閉じた親の子と孫の行は消え（tr を出さない）、aria-expanded=false・aria-controls は付けない（指す行が無い）・名前は「…を開く」・「子 N」は残る。親を開き直しても、中で閉じた子は閉じたまま（この画面の間は覚える）。口は読み直さない", async ({
  page,
}) => {
  const m = await setup(page);
  await open(page, ALL);
  await expect(rowsOf(page)).toHaveCount(8);
  const calls = m.listCalls.length;
  await toggleOf(page, "EG-104").click();
  expect(await numbers(page)).toEqual(["EG-100", "EG-104", "EG-106", "EG-121", "EG-140", "EG-130"]);
  await expect(toggleOf(page, "EG-104")).toHaveAttribute("aria-expanded", "false");
  await expect(toggleOf(page, "EG-104")).toHaveAccessibleName("EG-104 の子 2 件を開く");
  await expect(toggleOf(page, "EG-104")).not.toHaveAttribute("aria-controls");
  await expect(rowOf(page, "EG-104").locator(".k-list-tree-kids")).toHaveText("子 2 件");
  await toggleOf(page, "EG-100").click();
  expect(await numbers(page)).toEqual(["EG-100", "EG-140", "EG-130"]);
  await toggleOf(page, "EG-100").click();
  expect(await numbers(page)).toEqual(["EG-100", "EG-104", "EG-106", "EG-121", "EG-140", "EG-130"]);
  await expect(toggleOf(page, "EG-104")).toHaveAttribute("aria-expanded", "false");
  await toggleOf(page, "EG-104").click();
  expect(await numbers(page)).toEqual(TREE_ORDER);
  await expect(toggleOf(page, "EG-104")).toHaveAttribute(
    "aria-controls",
    (await rowOf(page, "EG-113").getAttribute("id"))!,
  );
  // 件数は開け閉めで変わらない
  await expect(count(page)).toHaveText("8 件");
  await expect.poll(() => m.listCalls.length).toBe(calls);
});

test("K1594-UI-003 キーボード：つまみは Tab で届くボタン。Enter・Space で開け閉め。右の矢印は開く（開いていれば何もしない）・左の矢印は閉じる。もう閉じている子の行のつまみで左の矢印を押すと、親のつまみに焦点が移る", async ({
  page,
}) => {
  await setup(page);
  await open(page, ALL);
  await expect(rowsOf(page)).toHaveCount(8);
  const top = toggleOf(page, "EG-100");
  const mid = toggleOf(page, "EG-104");
  expect(await top.evaluate((e) => `${e.tagName}/${(e as HTMLButtonElement).type}/${e.tabIndex}`)).toBe(
    "BUTTON/button/0",
  );
  await top.focus();
  await page.keyboard.press("Enter");
  await expect(top).toHaveAttribute("aria-expanded", "false");
  await expect(rowsOf(page)).toHaveCount(3);
  await expect(top).toBeFocused();
  await page.keyboard.press("Space");
  await expect(top).toHaveAttribute("aria-expanded", "true");
  await expect(rowsOf(page)).toHaveCount(8);
  await page.keyboard.press("ArrowRight");
  await expect(top).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("ArrowLeft");
  await expect(top).toHaveAttribute("aria-expanded", "false");
  // 一番上の段の閉じた親で左の矢印：動かない
  await page.keyboard.press("ArrowLeft");
  await expect(top).toBeFocused();
  await expect(top).toHaveAttribute("aria-expanded", "false");
  await page.keyboard.press("ArrowRight");
  await expect(top).toHaveAttribute("aria-expanded", "true");
  await mid.focus();
  await page.keyboard.press("ArrowLeft");
  await expect(mid).toHaveAttribute("aria-expanded", "false");
  await expect(mid).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(top).toBeFocused();
  await expect(top).toHaveAttribute("aria-expanded", "true");
});

test("K1594-UI-004 全部閉じた：「すべて閉じる」で一番上の段だけ（つまみは全部 aria-expanded=false）になり、字は「すべて開く」。押すと全部開く。親を 1 つ閉じただけなら字は「すべて閉じる」のまま。件数は変わらない", async ({
  page,
}) => {
  await setup(page);
  await open(page, ALL);
  await expect(rowsOf(page)).toHaveCount(8);
  await allBtn(page).click();
  expect(await numbers(page)).toEqual(["EG-100", "EG-140", "EG-130"]);
  await expect(table(page).locator('button[aria-expanded="true"]')).toHaveCount(0);
  await expect(allBtn(page)).toHaveText("すべて開く");
  await expect(count(page)).toHaveText("8 件");
  await allBtn(page).click();
  expect(await numbers(page)).toEqual(TREE_ORDER);
  await expect(table(page).locator('button[aria-expanded="false"]')).toHaveCount(0);
  await expect(allBtn(page)).toHaveText("すべて閉じる");
  await toggleOf(page, "EG-106").click();
  await expect(allBtn(page)).toHaveText("すべて閉じる");
  // すべて閉じてから 1 つ開くと「すべて閉じる」に戻る
  await allBtn(page).click();
  await expect(allBtn(page)).toHaveText("すべて開く");
  await toggleOf(page, "EG-100").click();
  await expect(allBtn(page)).toHaveText("すべて閉じる");
  expect(await numbers(page)).toEqual(["EG-100", "EG-104", "EG-106", "EG-140", "EG-130"]);
});

test("K1594-UI-005 絞り込み（薄い親）：答えが孫 2 件だけなら、親を ids で 2 回（親 → その親）読み、子の上に薄い親（data-ctx・札「絞り込みの外」・指を置いたときの一言）を段のまま出す。ids の口に言葉・scope_id・cursor は付けない。薄い親には選ぶ印が無く、件数は「2 件（ほかに絞り込みの外の親 3 件）」。字は普通の行より薄い色・状態の札は塗らない", async ({
  page,
}) => {
  const m = await setup(page, { rows: () => pick(13, 21) });
  await open(page, SCOPED);
  await expect(rowsOf(page)).toHaveCount(5);
  expect(await numbers(page)).toEqual(["EG-100", "EG-104", "EG-113", "EG-106", "EG-121"]);
  const ctx = await rowsOf(page).evaluateAll((els) => els.map((e) => e.hasAttribute("data-ctx")));
  expect(ctx).toEqual([true, true, false, true, false]);
  await expect
    .poll(() => idsCalls(m).map((q) => (q.get("ids") ?? "").split(",").sort()))
    .toEqual([[idOf(4), idOf(6)].sort(), [idOf(0)]]);
  for (const q of idsCalls(m)) {
    expect(q.get("view")).toBe("all");
    for (const k of ["q", "scope_id", "cursor", "sort"]) expect(q.get(k), k).toBeNull();
  }
  await expect(count(page)).toHaveText("2 件（ほかに絞り込みの外の親 3 件）");
  // 選ぶ印は条件に合う 2 行だけ。薄い親の選ぶ印のセルは空
  await expect(rowsOf(page).getByRole("checkbox")).toHaveCount(2);
  await expect(table(page).locator("thead").getByRole("checkbox")).toHaveCount(1);
  for (const n of ["EG-100", "EG-104", "EG-106"]) {
    const row = rowOf(page, n);
    await expect(row.getByRole("checkbox"), n).toHaveCount(0);
    await expect(row.locator("td.k-list-pick"), n).toHaveCount(1);
    await expect(row.locator(".k-list-tree-ctx-label"), n).toHaveText("絞り込みの外");
    await expect(row.locator(".k-list-tree-ctx .sr-only"), n).toHaveText("絞り込みの外");
    await expect(row.locator(".k-list-tree-ctx"), n).toHaveAttribute("title", CTX_HINT);
    await expect(toggleOf(page, n), n).toHaveAttribute("aria-expanded", "true");
  }
  await expect(rowOf(page, "EG-113").locator(".k-list-tree-ctx")).toHaveCount(0);
  const colorOf = (l: Locator) => l.evaluate((e) => getComputedStyle(e).color);
  const faded = await colorOf(rowOf(page, "EG-104").locator(".k-list-title-cell .k-list-link"));
  const plain = await colorOf(rowOf(page, "EG-113").locator(".k-list-title-cell .k-list-link"));
  expect(faded).not.toBe(plain);
  expect(faded).toBe(await colorOf(rowOf(page, "EG-104").locator(".k-list-tree-ctx")));
  const tagBg = (n: string) =>
    rowOf(page, n)
      .locator(".k-color-tag")
      .last()
      .evaluate((e) => getComputedStyle(e).backgroundColor);
  expect(await tagBg("EG-104")).toBe("rgba(0, 0, 0, 0)");
  expect(await tagBg("EG-113")).not.toBe("rgba(0, 0, 0, 0)");
  // 札の線はガントの案 A と同じ点線
  expect(
    await rowOf(page, "EG-104")
      .locator(".k-list-tree-ctx")
      .evaluate((e) => getComputedStyle(e).borderTopStyle),
  ).toBe("dashed");
  // 薄い親のつまみも使える（閉じると子が消え、件数は変わらない）
  await toggleOf(page, "EG-106").click();
  expect(await numbers(page)).toEqual(["EG-100", "EG-104", "EG-113", "EG-106"]);
  await expect(count(page)).toHaveText("2 件（ほかに絞り込みの外の親 3 件）");
});

test("K1594-UI-006 薄い親を押す：題名を押すと普通の行と同じく窓で開く（URL に open=EG-104）。窓を閉じても木はそのまま", async ({
  page,
}) => {
  await setup(page, { rows: () => pick(13, 21) });
  await open(page, ALL);
  await expect(rowsOf(page)).toHaveCount(5);
  await rowOf(page, "EG-104").locator(".k-list-title-cell .k-list-link").click();
  await expectPeek(page, "side");
  await expectArrived(page, (u) => u.searchParams.get("open") === "EG-104");
  await expect(rowOf(page, "EG-104")).toHaveAttribute("data-open", "true");
  await closeBtn(page).click();
  await expectClosed(page);
  expect(await numbers(page)).toEqual(["EG-100", "EG-104", "EG-113", "EG-106", "EG-121"]);
});

test("K1594-UI-007 言葉で探す（深い所に当たる）：言葉で孫 1 件が当たると、親とその親を薄く出して道を開く（EG-100 → EG-106 → EG-121）。行の口に q が付き、ids の口には付かない。先に閉じていた親も、言葉を替えたら全部開き直す", async ({
  page,
}) => {
  const m = await setup(page, { rows: (q) => (q.get("q") === "請求書の新しい" ? pick(21) : FAMILY) });
  await open(page, ALL);
  await expect(rowsOf(page)).toHaveCount(8);
  await toggleOf(page, "EG-100").click();
  await expect(rowsOf(page)).toHaveCount(3);
  await page.getByRole("searchbox", { name: "題名か番号で絞る" }).fill("請求書の新しい");
  await expect(rowsOf(page)).toHaveCount(3);
  await expect(count(page)).toHaveText("1 件（ほかに絞り込みの外の親 2 件）");
  expect(await numbers(page)).toEqual(["EG-100", "EG-106", "EG-121"]);
  expect(await rowsOf(page).evaluateAll((els) => els.map((e) => e.getAttribute("data-level")))).toEqual([
    "1",
    "2",
    "3",
  ]);
  await expect(toggleOf(page, "EG-100")).toHaveAttribute("aria-expanded", "true");
  await expect(toggleOf(page, "EG-106")).toHaveAttribute("aria-expanded", "true");
  await expect
    .poll(() => [rowCalls(m).at(-1)?.get("q"), rowCalls(m).at(-1)?.get("limit")])
    .toEqual(["請求書の新しい", "100"]);
  await expect.poll(() => idsCalls(m).length).toBe(2);
  for (const q of idsCalls(m)) expect(q.get("q")).toBeNull();
});

test("K1594-UI-008 見えない親：親が ids の口に答えられない（見えない・無い）子は一番上の段に出る（薄い親もつまみも無い）。ids の口は 1 回だけで、答えが無い親をもう一度は頼まない。件数は「2 件」", async ({
  page,
}) => {
  const m = await setup(page, { rows: () => pick(13, 40), visible: [] });
  await open(page, ALL);
  await expect(rowsOf(page)).toHaveCount(2);
  expect(await numbers(page)).toEqual(["EG-113", "EG-140"]);
  await expect(rowOf(page, "EG-113")).toHaveAttribute("data-level", "1");
  await expect(table(page).locator("tr[data-ctx]")).toHaveCount(0);
  await expect(table(page).locator("button[aria-expanded]")).toHaveCount(0);
  await expect(allBtn(page)).toHaveCount(0);
  await expect(count(page)).toHaveText("2 件");
  await expect.poll(() => idsCalls(m).map((q) => q.get("ids"))).toEqual([idOf(4)]);
});

test("K1594-UI-009 子だけ（答えが子と孫だけ）：答えに無い一番上の親（EG-100）だけが薄い親になり、答えに在る子（EG-104・EG-106）は普通の行のまま親になる。件数は「5 件（ほかに絞り込みの外の親 1 件）」。親子の無い答えは、つまみも「子 N」も「すべて閉じる」も無い（平らな一覧と同じ並び）", async ({
  page,
}) => {
  const m = await setup(page, { rows: () => pick(13, 15, 4, 21, 6) });
  await open(page, ALL);
  await expect(rowsOf(page)).toHaveCount(6);
  expect(await numbers(page)).toEqual(["EG-100", "EG-104", "EG-113", "EG-115", "EG-106", "EG-121"]);
  await expect(table(page).locator("tr[data-ctx]")).toHaveCount(1);
  await expect(rowOf(page, "EG-100")).toHaveAttribute("data-ctx", "true");
  await expect(count(page)).toHaveText("5 件（ほかに絞り込みの外の親 1 件）");
  await expect.poll(() => idsCalls(m).length).toBe(1);
  // 親だけ（一番上の段だけが届く）
  const p2 = await page.context().newPage();
  await setup(p2, { rows: () => pick(40, 0, 30) });
  await open(p2, ALL);
  await expect(rowsOf(p2)).toHaveCount(3);
  expect(await numbers(p2)).toEqual(["EG-140", "EG-100", "EG-130"]);
  await expect(table(p2).locator("button[aria-expanded]")).toHaveCount(0);
  await expect(table(p2).locator(".k-list-tree-kids")).toHaveCount(0);
  await expect(allBtn(p2)).toHaveCount(0);
  await expect(count(p2)).toHaveText("3 件");
});

test("K1594-UI-010 0 件：言葉で絞って 0 件は、見出しだけの表（行は無い）・件数「0 件」・一言「条件に合うチケットはありません」。「すべて閉じる」は出さない・ids の口は呼ばない・薄い親だけが残る形は作らない", async ({
  page,
}) => {
  const m = await setup(page, { rows: (q) => (q.get("q") ? [] : FAMILY) });
  await open(page, ALL);
  await expect(rowsOf(page)).toHaveCount(8);
  await page.getByRole("searchbox", { name: "題名か番号で絞る" }).fill("どこにも無い言葉");
  await expect(page.getByText("条件に合うチケットはありません")).toBeVisible();
  await expect(rowsOf(page)).toHaveCount(0);
  // 見出しだけの表（下絵の 0 件の形）：表は木のまま出て、見出しの行が見える。本文の行は 1 つも無い
  await expect(table(page)).toHaveAttribute("data-tree", "");
  await expect(table(page).locator("thead th").filter({ hasText: "題名" })).toBeVisible();
  await expect(table(page).locator("tbody tr")).toHaveCount(0);
  await expect(count(page)).toHaveText("0 件");
  await expect(allBtn(page)).toHaveCount(0);
  await expect(table(page).locator("tr[data-ctx]")).toHaveCount(0);
  expect(idsCalls(m)).toHaveLength(0);
});

test("K1594-UI-011 読み込み中：2 ページ目と親の読みが届くまで行を描かず、表の形の棒（読み込み中）を出したまま（途中で半端な木を出さない）。全部届いたら 1 回で木を出す（101 件＋薄い親 1 件）", async ({
  page,
}) => {
  const second = gate();
  const parents = gate();
  const first = Array.from({ length: 100 }, (_, k) => item(200 + k));
  const m = await mockList(page, {
    list: async (q) => {
      if (q.get("ids") !== null) {
        await parents.wait;
        return ok([t(0, "新料金プランの公開")], { next_cursor: null });
      }
      if (q.get("cursor") === "c1") {
        await second.wait;
        return ok([t(4, "料金ページを作り直す", 0)], { next_cursor: null });
      }
      return ok(first, { next_cursor: "c1" });
    },
  });
  await open(page, ALL);
  // 「行が 0」だけでは、まだ何も描いていないときも通る。読み込み中の棒が見えている（＝画面は待っている）ことを一緒に見る
  const loading = page.locator('.k-list-main .k-page-loading-body[data-state="loading"]');
  await expect.poll(() => m.listCalls.some((q) => q.get("cursor") === "c1")).toBe(true);
  await expect(loading).toBeVisible();
  await expect(table(page)).toHaveCount(0);
  second.open();
  await expect.poll(() => idsCalls(m).length).toBe(1);
  await expect(loading).toBeVisible();
  await expect(table(page)).toHaveCount(0);
  parents.open();
  await expect(rowsOf(page)).toHaveCount(102);
  await expect(loading).toHaveCount(0);
  await expect(count(page)).toHaveText("101 件（ほかに絞り込みの外の親 1 件）");
  await expect(rowsOf(page).last()).toContainText("料金ページを作り直す");
  await expect.poll(() => rowCalls(m).map((q) => q.get("limit"))).toEqual(["100", "100"]);
});

for (const [name, failAt] of [
  ["2 ページ目", "page"],
  ["親の読み（ids）", "ids"],
] as const) {
  test(`K1594-UI-012 失敗（${name}）：途中の口が失敗したら、読めた分も出さずに正本のエラーの 1 件（読み込めませんでした）。「もう一度」で最初から読み直して木が出る`, async ({
    page,
  }) => {
    let broken = true;
    const m = await mockList(page, {
      list: (q) => {
        const bad = { status: 500, body: { error: "server_error", code: "INTERNAL" } };
        if (q.get("ids") !== null) return broken && failAt === "ids" ? bad : ok(pick(0), { next_cursor: null });
        if (q.get("cursor") === "c1") return broken && failAt === "page" ? bad : ok(pick(4), { next_cursor: null });
        return ok(pick(13, 40), { next_cursor: "c1" });
      },
    });
    await open(page, ALL);
    await expect(page.getByText("読み込めませんでした")).toBeVisible();
    await expect(rowsOf(page)).toHaveCount(0);
    broken = false;
    const before = m.listCalls.length;
    await page.getByRole("button", { name: "もう一度" }).click();
    await expect(rowsOf(page)).toHaveCount(4);
    expect(await numbers(page)).toEqual(["EG-100", "EG-104", "EG-113", "EG-140"]);
    await expect.poll(() => m.listCalls.slice(before)[0]?.get("cursor") ?? null).toBeNull();
  });
}

test("K1594-UI-013 2,000 件を超えた：口が何回でも next_cursor を返すとき、20 回（2,000 件）で止め、表の上に「多いため最初の 2,000 件だけ出しています。帯で絞ってください」（role=status）と件数「2,000 件まで（続きは出していません）」。読みにかかった時間を performance の記録（kaname:list-tree-read・行 2,000・口 20 回）に残す", async ({
  page,
}, info) => {
  test.setTimeout(120_000);
  let n = 0;
  const m = await mockList(page, {
    list: () => {
      const from = n * 100;
      n += 1;
      return ok(
        Array.from({ length: 100 }, (_, k) => item(1000 + from + k)),
        { next_cursor: `c${n}` },
      );
    },
  });
  await open(page, ALL);
  await expect(rowsOf(page)).toHaveCount(2000, { timeout: 60_000 });
  await expect.poll(() => rowCalls(m).length).toBe(20);
  expect(idsCalls(m)).toHaveLength(0);
  await expect(page.getByRole("status").filter({ hasText: CAP_NOTE })).toHaveCount(1);
  // 一言は表の箱の中の帯（道具の行の上）
  const note = page.locator(".k-list-panel > .k-list-tree-note");
  await expect(note).toHaveText(CAP_NOTE);
  await expect(note.locator("svg")).toBeVisible();
  const noteBottom = await note.evaluate((e) => e.getBoundingClientRect().bottom);
  const toolsTop = await tools(page).evaluate((e) => e.getBoundingClientRect().top);
  expect(noteBottom).toBeLessThanOrEqual(toolsTop + 0.5);
  await expect(count(page)).toHaveText("2,000 件まで（続きは出していません）");
  await expect(page.getByRole("button", { name: "もっと見る" })).toHaveCount(0);
  const marks = await page.evaluate(
    (name) =>
      performance.getEntriesByName(name).map((e) => ({
        duration: e.duration,
        detail: (e as PerformanceMeasure).detail as { rows: number; parents: number; calls: number; capped: boolean },
      })),
    MEASURE,
  );
  expect(marks.length).toBeGreaterThan(0);
  const last = marks.at(-1)!;
  expect(last.detail).toEqual({ rows: 2000, parents: 0, calls: 20, capped: true });
  expect(last.duration).toBeGreaterThan(0);
  // 実測の記録（口は差し替え＝網と DB の時間は入らない。画面が 20 回読んで木にするまでの時間）
  info.annotations.push({ type: "list-tree-read-ms", description: String(Math.round(last.duration)) });
});

test("K1594-UI-014 表示設定の「まとめる」：はじめは「親子」が選ばれ、並べ方に「親子のときは、同じ親の子どうしで並べる」。「状態」「担当」は押せない形のまま。「なし」を押すと前の平らな一覧（答えの順・つまみ無し・件数は空・口は limit=50・「もっと見る」）になり、このブラウザに覚えて開き直しても平ら。「親子」に戻すと木に戻る", async ({
  page,
}) => {
  const m = await mockList(page, {
    list: (q) => {
      if (q.get("ids") !== null) return ok([], { next_cursor: null });
      if (q.get("limit") === "50") return ok(FAMILY, { next_cursor: q.get("cursor") ? null : "c1" });
      return ok(FAMILY, { next_cursor: null });
    },
  });
  await open(page, ALL);
  await expect(rowsOf(page)).toHaveCount(8);
  expect(await numbers(page)).toEqual(TREE_ORDER);
  let dlg = await settings(page);
  await expect(groupBtn(dlg, "親子")).toHaveAttribute("aria-pressed", "true");
  await expect(groupBtn(dlg, "なし")).toHaveAttribute("aria-pressed", "false");
  for (const name of ["親子", "なし"]) await expect(groupBtn(dlg, name), name).not.toHaveAttribute("aria-disabled");
  for (const name of ["状態", "担当"]) await expect(groupBtn(dlg, name), name).toHaveAttribute("aria-disabled", "true");
  await expect(dlg).toContainText("親子のときは、同じ親の子どうしで並べる");
  await groupBtn(dlg, "状態").click({ force: true });
  await expect(groupBtn(dlg, "親子")).toHaveAttribute("aria-pressed", "true");
  await groupBtn(dlg, "なし").click();
  await expect(groupBtn(dlg, "なし")).toHaveAttribute("aria-pressed", "true");
  await expect(dlg).not.toContainText("親子のときは、同じ親の子どうしで並べる");
  await expect.poll(() => m.listCalls.at(-1)?.get("limit")).toBe("50");
  await expect(table(page)).not.toHaveAttribute("data-tree");
  await expect(rowsOf(page)).toHaveCount(8);
  await expect.poll(() => numbers(page)).toEqual(FAMILY.map((r) => r.number));
  await expect(table(page).locator("button[aria-expanded]")).toHaveCount(0);
  await expect(table(page).locator("tr[data-level]")).toHaveCount(0);
  await expect(allBtn(page)).toHaveCount(0);
  expect((await count(page).innerText()).trim()).toBe("");
  expect(await page.evaluate((k) => window.localStorage.getItem(k), GROUP_KEY)).toBe("none");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "もっと見る" })).toBeVisible();
  // 開き直しても平ら（木の読み limit=100 を走らせない）
  const before = m.listCalls.length;
  await page.reload();
  await expect(rowsOf(page)).toHaveCount(8);
  await expect(table(page)).not.toHaveAttribute("data-tree");
  await expect.poll(() => m.listCalls.slice(before).map((q) => q.get("limit"))).toEqual(["50"]);
  dlg = await settings(page);
  await expect(groupBtn(dlg, "なし")).toHaveAttribute("aria-pressed", "true");
  await groupBtn(dlg, "親子").click();
  await expect(table(page)).toHaveAttribute("data-tree", "");
  expect(await numbers(page)).toEqual(TREE_ORDER);
  await expect(count(page)).toHaveText("8 件");
  expect(await page.evaluate((k) => window.localStorage.getItem(k), GROUP_KEY)).toBe("family");
});

test("K1594-UI-015 自分に関わるものは木にしない：「まとめる＝親子」のままでも /tickets（自分に関わるもの）の口は前のまま（limit=50 の 1 回・limit=100 で全部読まない・ids を呼ばない）で、表につまみも段も無い", async ({
  page,
}) => {
  const m = await setup(page);
  await open(page, "/tickets");
  await expect(rowsOf(page)).toHaveCount(8);
  await expect(table(page)).not.toHaveAttribute("data-tree");
  await expect(table(page).locator("button[aria-expanded]")).toHaveCount(0);
  await expect(table(page).locator("tr[data-level]")).toHaveCount(0);
  expect(idsCalls(m)).toHaveLength(0);
  await expect.poll(() => m.listCalls.map((q) => [q.get("view"), q.get("limit")])).toEqual([["mine", "50"]]);
});

test("K1594-UI-016 窓で開いている行：開いている行（EG-113）が 2 段とも閉じた親の下にあるとき、戻る・進むでその行の窓が開くと、親（EG-100・EG-104）が両方開いて行が見える（data-open）。窓を開いたまま親を閉じ直せる（開き直さない）", async ({
  page,
}) => {
  await setup(page);
  await open(page, ALL);
  await expect(rowsOf(page)).toHaveCount(8);
  await rowOf(page, "EG-113").locator(".k-list-title-cell .k-list-link").click();
  await expectPeek(page, "side");
  await expectArrived(page, (u) => u.searchParams.get("open") === "EG-113");
  await page.goBack();
  await expectClosed(page);
  // 2 段とも閉じる（中の EG-104 を閉じてから、上の EG-100 を閉じる）
  await toggleOf(page, "EG-104").click();
  await expect(toggleOf(page, "EG-104")).toHaveAttribute("aria-expanded", "false");
  await toggleOf(page, "EG-100").click();
  await expect(rowsOf(page)).toHaveCount(3);
  await page.goForward();
  await expectPeek(page, "side");
  await expect(rowOf(page, "EG-113")).toHaveAttribute("data-open", "true");
  await expect(toggleOf(page, "EG-100")).toHaveAttribute("aria-expanded", "true");
  await expect(toggleOf(page, "EG-104")).toHaveAttribute("aria-expanded", "true");
  // 開いていない枝（EG-106）は開いたまま・ほかの行に印は付かない
  await expect(table(page).locator("tr[data-open]")).toHaveCount(1);
  // 窓を開いたまま閉じ直す：閉じたまま（窓の行のために開き直さない）。窓は開いたまま
  await toggleOf(page, "EG-100").dispatchEvent("click");
  await expect(toggleOf(page, "EG-100")).toHaveAttribute("aria-expanded", "false");
  await expect(rowsOf(page)).toHaveCount(3);
  await expectPeek(page, "side");
  await expect(toggleOf(page, "EG-100")).toHaveAttribute("aria-expanded", "false");
});

for (const w of [320, 375, 1280] as const) {
  test(`K1594-UI-017 幅 ${w}：頁は横にあふれず、表の箱（.k-list-scroll）は画面の中。${w < 768 ? "列は 題名 → 番号 → 種別 の順（題名は選ぶ印のすぐ後）・字下げは 1 段 12（2 段で止まる）・札「絞り込みの外」は印だけ（読み上げの字は残る）・件数の補足・「まとめて操作」「CSV で取り込む」・ガントのタブは出さない・つまみの押せる範囲は 44×44（見た目は 24）" : "列の並びは前のまま（種別 → 番号 → 題名）・字下げは 1 段 20・札に字が見える・「まとめて操作」「CSV で取り込む」・ガントのタブが見える"}。題名の列の中の物（つまみ・題名・子の数・札）は重ならず、つまみと題名のリンクは 24px 以上`, async ({
    page,
  }) => {
    const phone = w < 768;
    await setup(page, { rows: () => pick(13, 15, 21, 40) });
    await open(page, SCOPED, w);
    await expect(rowsOf(page)).toHaveCount(7);
    expect(await overflowX(page)).toBe(0);
    const card = await page.locator(".k-list-scroll").evaluate((e) => {
      const r = e.getBoundingClientRect();
      return { left: r.left, right: r.right };
    });
    expect(card.left).toBeGreaterThanOrEqual(0);
    expect(card.right).toBeLessThanOrEqual(w);
    // 列の並び
    const heads = (await table(page).locator("thead th").allInnerTexts()).map((s) => s.trim()).filter(Boolean);
    expect(heads.slice(0, 3)).toEqual(phone ? ["題名", "番号", "種別"] : ["種別", "番号", "題名"]);
    // スマホでは出さない道具とタブ（下絵の hide-ph）
    for (const name of ["まとめて操作", "CSV で取り込む"]) {
      const tool = tools(page).getByText(name, { exact: true });
      if (phone) await expect(tool, name).toBeHidden();
      else await expect(tool, name).toBeVisible();
    }
    const gantt = views(page).locator('[data-view="gantt"]');
    if (phone) await expect(gantt).toBeHidden();
    else await expect(gantt).toBeVisible();
    await expect(tools(page).getByRole("button", { name: "表示設定" })).toBeVisible();
    await expect(allBtn(page)).toBeVisible();
    // 「すべて閉じる」の絵は 14px
    expect(
      await allBtn(page)
        .locator("svg")
        .evaluate((e) => Math.round(e.getBoundingClientRect().width)),
    ).toBe(14);
    // つまみ：見た目は 24×24。スマホは押せる範囲（::after）が 44×44
    const hit = await toggleOf(page, "EG-104").evaluate((e) => {
      const r = e.getBoundingClientRect();
      const a = getComputedStyle(e, "::after");
      return {
        w: Math.round(r.width),
        h: Math.round(r.height),
        content: a.content,
        aw: parseFloat(a.width),
        ah: parseFloat(a.height),
      };
    });
    expect([hit.w, hit.h]).toEqual([24, 24]);
    if (phone) {
      expect(hit.aw).toBeGreaterThanOrEqual(44);
      expect(hit.ah).toBeGreaterThanOrEqual(44);
    } else expect(hit.content).toBe("none");
    // 表の箱は縦に動かない（押せる範囲のはみ出しで縦の送りを作らない）
    expect(await page.locator(".k-list-scroll").evaluate((e) => e.scrollHeight - e.clientHeight)).toBeLessThanOrEqual(
      0,
    );
    // 字下げ：段ごとの幅（EG-100 → EG-104 → EG-113）
    const indentOf = (n: string) =>
      rowOf(page, n)
        .locator(".k-list-tree-indent")
        .evaluate((e) => e.getBoundingClientRect().width);
    // 幅は小数で揺れることがあるので、決めた値から 0.5px より近いことを見る（ちょうどの数では比べない）
    const step = phone ? 12 : 20;
    expect(await indentOf("EG-100")).toBeCloseTo(0, 0);
    expect(await indentOf("EG-104")).toBeCloseTo(step, 0);
    expect(await indentOf("EG-113")).toBeCloseTo(step * 2, 0);
    expect(await indentOf("EG-140")).toBeCloseTo(0, 0);
    // 札と件数の補足
    const label = rowOf(page, "EG-104").locator(".k-list-tree-ctx-label");
    if (phone) await expect(label).toBeHidden();
    else await expect(label).toBeVisible();
    await expect(label).toHaveText("絞り込みの外");
    await expect(rowOf(page, "EG-104").locator(".k-list-tree-ctx .sr-only")).toHaveText("絞り込みの外");
    await expect(rowOf(page, "EG-104").locator(".k-list-tree-ctx svg")).toBeVisible();
    if (phone) {
      await expect(count(page).locator(".k-list-tree-count-extra")).toBeHidden();
      // スマホの幅：題名の列は送らずに見える（つまみ・札の印が画面の中）
      const ctxRight = await rowOf(page, "EG-104")
        .locator(".k-list-tree-ctx")
        .evaluate((e) => e.getBoundingClientRect().right);
      expect(ctxRight).toBeLessThanOrEqual(w);
    } else await expect(count(page)).toHaveText("4 件（ほかに絞り込みの外の親 3 件）");
    // 題名の列の中：物が横に重ならず、セルからはみ出さない。押す所は 24px 以上
    const bad = await rowsOf(page).evaluateAll((rows) => {
      const out: string[] = [];
      for (const row of rows) {
        const cell = row.querySelector(".k-list-title-cell");
        const line = row.querySelector(".k-list-tree-line");
        if (!cell || !line) {
          out.push("題名の列が無い");
          continue;
        }
        const name = row.querySelector(".k-list-number")?.textContent ?? "?";
        const c = cell.getBoundingClientRect();
        // 読み上げだけの字（sr-only・場所を取らない）は並びに数えない
        const parts = [...line.children]
          .filter((e) => !e.classList.contains("sr-only"))
          .map((e) => ({ cls: e.className, r: e.getBoundingClientRect() }))
          .filter((p) => p.r.width > 0);
        for (let i = 1; i < parts.length; i++)
          if (parts[i]!.r.left < parts[i - 1]!.r.right - 0.5)
            out.push(`${name}：${parts[i - 1]!.cls} と ${parts[i]!.cls} が重なる`);
        const lastPart = parts.at(-1);
        if (lastPart && lastPart.r.right > c.right + 0.5) out.push(`${name}：${lastPart.cls} がセルからはみ出す`);
        for (const e of line.querySelectorAll("button, a")) {
          const r = e.getBoundingClientRect();
          if (r.width < 24 || r.height < 24)
            out.push(`${name}：押す所が小さい ${e.tagName} ${Math.round(r.width)}×${Math.round(r.height)}`);
        }
      }
      return out;
    });
    expect(bad).toEqual([]);
  });
}

test("K1594-UI-018 深い段：口が 4 段より深い行を返しても、字下げは 2 段の位置で止まり（data-depth=2）、段は data-level 4・5 と「4 段目」「5 段目」の字で分かる", async ({
  page,
}) => {
  const deep = [t(50, "一番上"), t(51, "子", 50), t(52, "孫", 51), t(53, "ひ孫", 52), t(54, "その下", 53)];
  await setup(page, { rows: () => deep, visible: deep });
  await open(page, ALL);
  await expect(rowsOf(page)).toHaveCount(5);
  expect(
    await rowsOf(page).evaluateAll((els) =>
      els.map((e) => `${e.getAttribute("data-level")}/${e.getAttribute("data-depth")}`),
    ),
  ).toEqual(["1/0", "2/1", "3/2", "4/2", "5/2"]);
  await expect(rowOf(page, "EG-153").locator(".k-list-tree-deep")).toHaveText("4 段目");
  await expect(rowOf(page, "EG-154").locator(".k-list-tree-deep")).toHaveText("5 段目");
  await expect(rowOf(page, "EG-152").locator(".k-list-tree-deep")).toHaveCount(0);
});

test("K1594-UI-019 並べ方を替える：表示設定で「期限の近い順」にすると、行の口に sort=due_on と limit=100 が付いて読み直し、先に閉じていた親は全部開き直す", async ({
  page,
}) => {
  const m = await setup(page);
  await open(page, ALL);
  await expect(rowsOf(page)).toHaveCount(8);
  await allBtn(page).click();
  await expect(rowsOf(page)).toHaveCount(3);
  const dlg = await settings(page);
  await kPick(page, dlg.getByRole("combobox", { name: "並べ方", exact: true }), "期限の近い順");
  await expect.poll(() => rowCalls(m).at(-1)?.get("sort")).toBe("due_on");
  await expect.poll(() => rowCalls(m).at(-1)?.get("limit")).toBe("100");
  await expect(rowsOf(page)).toHaveCount(8);
  await expect(table(page).locator('button[aria-expanded="false"]')).toHaveCount(0);
});

test("K1594-MK-001 モック /dev/mock/f7/f7-list-tree（幅 1440・375）：木の表（data-tree）に 3 段の行・つまみ（aria-expanded）・「子 N」・薄い親（data-ctx・選ぶ印なし・札「絞り込みの外」）・件数「8 件（ほかに絞り込みの外の親 2 件）」（375 は補足を出さない）・「すべて閉じる」。つまみを押すと子の行が消える。頁は横にあふれない", async ({
  page,
}) => {
  for (const w of [1440, 375]) {
    await page.setViewportSize({ width: w, height: 900 });
    await page.goto("/dev/mock/f7/f7-list-tree");
    const tb = page.locator("table.k-list-table[data-tree]");
    await expect(tb).toHaveCount(1);
    const rows = tb.locator("tbody tr[data-ticket]");
    await expect(rows).toHaveCount(10);
    await expect(tb.locator('tr[data-level="3"]').first()).toBeVisible();
    await expect(tb.locator("tr[data-ctx]")).toHaveCount(2);
    await expect(tb.locator("tr[data-ctx] input[type=checkbox]")).toHaveCount(0);
    await expect(tb.locator("tr[data-ctx] .k-list-tree-ctx-label").first()).toHaveText("絞り込みの外");
    await expect(tb.locator(".k-list-tree-kids").first()).toContainText("子");
    const value = page.locator('[aria-label="一覧の道具"] [data-value]');
    await expect(value).toContainText("8 件");
    if (w >= 768) await expect(value).toHaveText("8 件（ほかに絞り込みの外の親 2 件）");
    else await expect(value.locator(".k-list-tree-count-extra")).toBeHidden();
    await expect(page.getByRole("button", { name: "すべて閉じる", exact: true })).toBeVisible();
    const first = tb.locator('button[aria-expanded="true"]').first();
    await first.click();
    await expect.poll(() => rows.count()).toBeLessThan(10);
    expect(await overflowX(page), `幅 ${w}`).toBe(0);
  }
});
