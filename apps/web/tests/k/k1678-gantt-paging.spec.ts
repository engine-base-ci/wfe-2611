// K-1678「ガントを 50 行ずつ読み、もっと見るで続ける」の画面の段の試験（実 Chrome）。
//   下絵：T-69-mock の「2. ガント」（右上に「2,000 件中 50 件を表示・期間」・表の下の真ん中に「もっと見る」）。
//   口は一覧の listTickets（gantt=true）を網の手前で差し替える（f7-list-mock.ts の mockMine・木と範囲の答えは gantt-mock.ts）。時計は 2026-11-02 月曜 10:00 日本時間に止める。
//   本体は 18 行の高さで、見える行だけが描かれる（svar）。手元の行数は右上の字で見る。
//   固定の待ちは「来ないことを見る」所だけ（kit.ts の quietFor）。日の目盛りの 1 日は 32。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Locator, type Page, type Route } from "@playwright/test";
import { expectDisabled } from "../_lib/hydrated";
import { mineBtn } from "./band-kit";
import { ME, SALES, SUZUKI, idOf, item, mockMine, ok, type MineMock, type Reply } from "./f7-list-mock";
import { ganttReply, isGantt } from "./gantt-mock";
import { quietFor } from "./kit";
import { gate, open, overflowX } from "./list-mock";
import { mockPriorities } from "./priorities-mock";

test.use({ timezoneId: "Asia/Tokyo" });

const NOW = "2026-11-02T10:00:00+09:00";
const PATH = `/tickets?view=gantt&scope=${SALES}`;
const DAY = 32;
const STALE_NOTE = "表示を新しくできなかったので";

interface At {
  due: string | null;
  start?: string;
  parent?: number;
  who?: string;
}
type Row = ReturnType<typeof item>;
const g = (i: number, at: At): Row =>
  item(i, {
    number: `EG-${i}`,
    title: `仕事 ${i}`,
    start_on: at.start ?? null,
    due_on: at.due,
    parent_ticket_id: at.parent ? idOf(at.parent) : null,
    depth: at.parent ? 2 : 1,
    assignee: { id: at.who ?? SUZUKI, display_name: at.who === ME ? "高本" : "鈴木" },
  });
/** 2026-11-02 から n 日後 */
const after = (n: number): string => new Date(Date.UTC(2026, 10, 2 + n)).toISOString().slice(0, 10);
/** 1 日に 1 件ずつ期限の来る行（n 件・番号は from から・最初の期限は 11/2 の lead 日後） */
const daily = (n: number, from = 1, lead = 0): Row[] =>
  Array.from({ length: n }, (_, k) => g(from + k, { due: after(lead + k) }));
/** 動かす棒（11/2〜11/5） */
const MOVER = 9001;
const mover = (): Row => g(MOVER, { start: "2026-11-02", due: "2026-11-05" });

interface World {
  m: MineMock;
  rows: Row[];
  patches: number;
  /** 棒の口の答えを替える（undefined ならいつもの答え） */
  answer: (q: URLSearchParams, call: number) => Reply | undefined | Promise<Reply | undefined>;
}
async function setup(
  page: Page,
  rows: Row[],
  o: { answer?: World["answer"]; hits?: (q: URLSearchParams, all: Row[]) => Row[] } = {},
): Promise<World> {
  const w = { rows, patches: 0, answer: o.answer ?? (() => undefined) } as World;
  let calls = 0;
  w.m = await mockMine(page, {
    reply: async (q) => {
      if (!isGantt(q)) return ok([], { next_cursor: null });
      calls += 1;
      const own = await w.answer(q, calls);
      if (own) return own;
      const who = q.get("assignee_ids");
      const hits = o.hits ? o.hits(q, w.rows) : w.rows.filter((r) => !who || r.assignee.id === who);
      return ganttReply(q, hits, w.rows);
    },
  });
  // 期限を動かす口：今の行を書き替える
  await page.route(/\/api\/v1\/tickets\/[^/?]+$/, async (route: Route) => {
    const req = route.request();
    if (req.method() !== "PATCH") return route.fallback();
    const id = new URL(req.url()).pathname.split("/").pop()!;
    const body = req.postDataJSON() as { due_on: string; start_on?: string };
    w.rows = w.rows.map((r) =>
      r.id === id ? { ...r, due_on: body.due_on, ...(body.start_on ? { start_on: body.start_on } : {}) } : r,
    );
    w.patches += 1;
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ data: { changed: true } }),
    });
  });
  await mockPriorities(page);
  await page.clock.setFixedTime(new Date(NOW));
  return w;
}
async function openGantt(page: Page, width = 1440) {
  await open(page, PATH, width);
  await expect(page.locator(".k-f7-gantt-frame[data-placed]")).toBeAttached();
}
/** 棒の口の呼び出し（件数・続きの鍵） */
const reads = (w: World) => w.m.listCalls.filter(isGantt).map((q) => `${q.get("limit")}:${q.get("cursor") ?? "-"}`);
const count = (p: Page): Locator => p.locator(".k-f7-gantt-summary");
const more = (p: Page): Locator => p.getByRole("button", { name: "もっと見る", exact: true });
/** 本体を縦に最後まで送る（「もっと見る」は最後まで送った時だけ出る・K-1900）。送る箱が無い（行が全部見えている）ときは何もしない */
const toEnd = (p: Page) =>
  p.evaluate(() => {
    const y = [...document.querySelectorAll<HTMLElement>(".k-f7-gantt-body *")].find(
      (e) => e.scrollHeight > e.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(e).overflowY),
    );
    if (y) y.scrollTop = y.scrollHeight;
  });
/** 最後まで送って「もっと見る」が出るのを待つ */
async function showMore(p: Page) {
  await expect(async () => {
    await toEnd(p);
    await expect(more(p)).toBeVisible({ timeout: 1_000 });
  }).toPass();
}
/** 本体の縦の位置（送る箱が無ければ null） */
const topOf = (p: Page) =>
  p.evaluate(() => {
    const y = [...document.querySelectorAll<HTMLElement>(".k-f7-gantt-body *")].find(
      (e) => e.scrollHeight > e.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(e).overflowY),
    );
    return y ? y.scrollTop : null;
  });
/** 最後まで送って「もっと見る」を押し、送る前の位置へ戻る（上の行の棒は、見えている所だけ描かれるため） */
async function clickMore(p: Page) {
  const top = await topOf(p);
  await showMore(p);
  await more(p).click();
  if (top === null) return;
  await p.evaluate((v) => {
    const y = [...document.querySelectorAll<HTMLElement>(".k-f7-gantt-body *")].find(
      (e) => e.scrollHeight > e.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(e).overflowY),
    );
    if (y) y.scrollTop = v;
  }, top);
}
const retry = (p: Page): Locator => p.getByRole("button", { name: "もう一度", exact: true });
const failLine = (p: Page): Locator => p.locator('.k-list-more[role="alert"]');
const bar = (p: Page, i: number): Locator => p.locator(".wx-bar").filter({ hasText: new RegExp(`EG-${i}(?!\\d)`) });
const gridRow = (p: Page, i: number): Locator =>
  p.locator(".wx-grid .wx-row").filter({ hasText: new RegExp(`EG-${i}(?!\\d)`) });
const fold = (p: Page, i: number): Locator => gridRow(p, i).locator('[data-action="open-task"]');
const leftOf = async (l: Locator): Promise<number> => (await l.boundingBox())!.x;

/** 本体の横に送る箱と、縦に送る箱の位置と大きさ */
const scrolls = (p: Page) =>
  p.evaluate(() => {
    const all = [...document.querySelectorAll<HTMLElement>(".k-f7-gantt-body *")];
    const x = [...document.querySelectorAll<HTMLElement>(".k-f7-gantt-body .wx-chart")].find(
      (e) => e.scrollWidth > e.clientWidth,
    );
    const y = all.find(
      (e) => e.scrollHeight > e.clientHeight + 100 && /auto|scroll/.test(getComputedStyle(e).overflowY),
    );
    return { left: x?.scrollLeft ?? -1, width: x?.scrollWidth ?? -1, top: y?.scrollTop ?? -1 };
  });
const scrollBody = (p: Page, to: { left?: number; top?: number }) =>
  p.evaluate((v) => {
    const all = [...document.querySelectorAll<HTMLElement>(".k-f7-gantt-body *")];
    const x = [...document.querySelectorAll<HTMLElement>(".k-f7-gantt-body .wx-chart")].find(
      (e) => e.scrollWidth > e.clientWidth,
    );
    const y = all.find(
      (e) => e.scrollHeight > e.clientHeight + 100 && /auto|scroll/.test(getComputedStyle(e).overflowY),
    );
    if (x && v.left !== undefined) x.scrollLeft = v.left;
    if (y && v.top !== undefined) y.scrollTop = v.top;
  }, to);

/** 動かす棒を 5 日後ろへ動かして「11/10 にする」まで押す */
async function moveBar(page: Page) {
  const box = (await bar(page, MOVER).boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 2 * DAY, y, { steps: 5 });
  await page.mouse.move(x + 5 * DAY, y, { steps: 5 });
  await page.mouse.up();
  const dlg = page.getByRole("dialog", { name: "期限を動かしますか", exact: true });
  await dlg.getByRole("textbox", { name: "理由", exact: true }).fill("先方の都合で後ろへ");
  await dlg.getByRole("button", { name: "11/10 にする", exact: true }).click();
  await expect(dlg).toHaveCount(0);
}
/** 網の上で止まった棒の口（件数・続きの鍵） */
function watchStopped(page: Page): string[] {
  const stopped: string[] = [];
  page.on("requestfailed", (req) => {
    const u = new URL(req.url());
    if (/\/api\/v1\/tickets$/.test(u.pathname) && isGantt(u.searchParams))
      stopped.push(`${u.searchParams.get("limit")}:${u.searchParams.get("cursor") ?? "-"}`);
  });
  return stopped;
}

test("K1678-UI-001 開いたときの棒の口は 1 回（limit=50）だけで描く。「もっと見る」を押すと次の 50 行・読んでいる間は押せない（2 回押しても口は 1 回）。右上は「120 件中 50 件を表示・期間」→「120 件中 100 件を表示・期間」→ 全部出たら「120 件・期間」で「もっと見る」は消える。期間の字は最初から全部の分", async ({
  page,
}) => {
  const hold = gate();
  const w = await setup(page, daily(120), {
    answer: async (q) => {
      if (q.get("cursor") === "g50") await hold.wait;
      return undefined;
    },
  });
  await openGantt(page);
  const period = "・2026/11/2〜2027/3/1";
  await expect(count(page)).toHaveText(`120 件中 50 件を表示${period}`);
  await expect(bar(page, 1)).toBeVisible();
  await quietFor(page, 500);
  await expect.poll(() => reads(w)).toEqual(["50:-"]);
  await clickMore(page);
  await expect.poll(() => reads(w)).toEqual(["50:-", "50:g50"]);
  const reading = page.locator(".k-list-more button");
  await expectDisabled(reading);
  await reading.click({ force: true });
  await expect(count(page)).toHaveText(`120 件中 50 件を表示${period}`);
  hold.open();
  await expect(count(page)).toHaveText(`120 件中 100 件を表示${period}`);
  await clickMore(page);
  await expect(count(page)).toHaveText(`120 件${period}`);
  await expect(page.locator(".k-list-more")).toHaveCount(0);
  await expect.poll(() => reads(w)).toEqual(["50:-", "50:g50", "50:g100"]);
});

test("K1678-UI-002 横の期間は最初の 50 行の時から全部の分（10/26〜3/14 の 140 日）。横と縦に送ってから「もっと見る」を押しても、横の幅・横の位置・縦の位置は動かない", async ({
  page,
}) => {
  await setup(page, daily(120));
  await openGantt(page);
  await expect(count(page)).toContainText("120 件中 50 件を表示");
  const first = await scrolls(page);
  expect(first.width).toBeGreaterThanOrEqual(139 * DAY);
  await scrollBody(page, { left: 10 * DAY, top: 300 });
  await expect.poll(async () => (await scrolls(page)).left).toBe(10 * DAY);
  await expect.poll(async () => (await scrolls(page)).top).toBe(300);
  // 「もっと見る」は最後まで送った時だけ出る（K-1900）。押した時の縦の位置（最後）のまま動かない
  await showMore(page);
  const end = (await scrolls(page)).top;
  expect(end).toBeGreaterThan(300);
  await more(page).click();
  await expect(count(page)).toContainText("120 件中 100 件を表示");
  await expect.poll(() => scrolls(page)).toEqual({ left: 10 * DAY, width: first.width, top: end });
});

test("K1678-UI-003 読む間に前の日の行が足されて期間が左へ伸びた：横の幅は新しい期間になり、左の端に見えていた日（11/5）は保つ。もう出ている行がもう 1 回来ても 1 行だけ", async ({
  page,
}) => {
  const w = await setup(page, daily(120));
  await openGantt(page);
  await expect(count(page)).toContainText("120 件中 50 件を表示");
  const first = await scrolls(page);
  await scrollBody(page, { left: 10 * DAY });
  await expect.poll(async () => (await scrolls(page)).left).toBe(10 * DAY);
  // 10/5 の行が先頭に入る：続きの頁は 1 つ前の行（EG-50）から始まり、期間の最初は 10/26 から 9/28 へ 28 日伸びる
  w.rows = [g(500, { due: "2026-10-05" }), ...w.rows];
  await clickMore(page);
  await expect(count(page)).toHaveText("121 件中 99 件を表示・2026/10/5〜2027/3/1");
  await expect.poll(async () => (await scrolls(page)).left).toBe(38 * DAY);
  await expect.poll(async () => (await scrolls(page)).width).toBe(first.width + 28 * DAY);
});

test("K1678-UI-004 期限の無い親（子 60 件・11/2〜12/31）の棒は、子が 49 件しか届いていない最初の時から全部の長さ（60 日）。続きを読んでも長さは同じ", async ({
  page,
}) => {
  const kids = Array.from({ length: 60 }, (_, k) => g(1 + k, { due: after(k), parent: 900 }));
  await setup(page, [g(900, { due: null }), ...kids]);
  await openGantt(page);
  await expect(count(page)).toHaveText("61 件中 50 件を表示・2026/11/2〜2026/12/31");
  const width = async () => Math.round((await bar(page, 900).boundingBox())!.width);
  await expect(bar(page, 900).locator('.k-f7-gantt-bar[data-kind="parent"]')).toBeVisible();
  const before = await width();
  expect(Math.abs(before - 60 * DAY)).toBeLessThanOrEqual(4);
  await clickMore(page);
  await expect(count(page)).toHaveText("61 件・2026/11/2〜2026/12/31");
  expect(await width()).toBe(before);
});

test("K1678-UI-005 閉じた親の子ばかりの続き：子 300 件の親を閉じて「もっと見る」を押すと、見える行が増えるまで続けて読む（limit=100）。親は続きを読んでも閉じたまま", async ({
  page,
}) => {
  const kids = Array.from({ length: 300 }, (_, k) => g(1 + k, { due: "2026-11-10", parent: 900 }));
  const w = await setup(page, [g(900, { due: "2026-12-25" }), ...kids, ...daily(5, 401, 30)]);
  await openGantt(page);
  await expect(gridRow(page, 1)).toBeVisible();
  await fold(page, 900).click();
  await expect(gridRow(page, 1)).toHaveCount(0);
  await clickMore(page);
  await expect(count(page)).toContainText("306 件・");
  await expect(gridRow(page, 401)).toBeVisible();
  await expect(gridRow(page, 405)).toBeVisible();
  await expect(gridRow(page, 1)).toHaveCount(0);
  await expect(more(page)).toHaveCount(0);
  await expect.poll(() => reads(w)).toEqual(["50:-", "50:g50", "100:g100", "100:g200", "100:g300"]);
  // 開けば、届いていた子が出る
  await fold(page, 900).click();
  await expect(gridRow(page, 1)).toBeVisible();
});

test("K1678-UI-006 50 行までで全部：右上は「3 件・期間」で「もっと見る」は無い。棒の口は 1 回のまま", async ({
  page,
}) => {
  const w = await setup(page, daily(3));
  await openGantt(page);
  await expect(count(page)).toHaveText("3 件・2026/11/2〜2026/11/4");
  await expect(more(page)).toHaveCount(0);
  await quietFor(page, 500);
  await expect.poll(() => reads(w)).toEqual(["50:-"]);
});

test("K1678-UI-007 続きの鍵が読めない（409・E-LST-001）：鍵なしで読み直し、正本の文「一覧の続きを読めませんでした。最初から読み直してください」を出す。棒は残り、「もっと見る」で新しい鍵から続けられる", async ({
  page,
}) => {
  let broken = true;
  const w = await setup(page, daily(120), {
    answer: (q) => {
      if (q.get("cursor") === null || !broken) return undefined;
      broken = false;
      return { status: 409, body: { error: "conflict", code: "E-LST-001" } };
    },
  });
  await openGantt(page);
  await clickMore(page);
  await expect(failLine(page)).toContainText("一覧の続きを読めませんでした。最初から読み直してください");
  await expect.poll(() => reads(w)).toEqual(["50:-", "50:g50", "50:-"]);
  await expect(count(page)).toContainText("120 件中 50 件を表示");
  await expect(bar(page, 1)).toBeVisible();
  await clickMore(page);
  await expect(count(page)).toContainText("120 件中 100 件を表示");
  await expect(failLine(page)).toHaveCount(0);
});

test("K1678-UI-008 続きの読みが送りすぎ（429・2 秒）：棒は残し、待つ文と「もう一度」。待つ秒の間は押せず、たった後に押すと続きが読める", async ({
  page,
}) => {
  let limited = true;
  const w = await setup(page, daily(120), {
    answer: (q) =>
      q.get("cursor") !== null && limited
        ? { status: 429, body: { error: "rate_limited", code: "RATE_LIMITED", retry_after_sec: 2 } }
        : undefined,
  });
  await openGantt(page);
  await clickMore(page);
  await expect(failLine(page)).toContainText("送りすぎです。2秒たってから、もう一度お試しください");
  await expectDisabled(retry(page));
  await expect(count(page)).toContainText("120 件中 50 件を表示");
  limited = false;
  await expect(retry(page)).toBeEnabled();
  await expect.poll(() => reads(w)).toEqual(["50:-", "50:g50"]);
  await retry(page).click();
  await expect(count(page)).toContainText("120 件中 100 件を表示");
  await expect(failLine(page)).toHaveCount(0);
});

test("K1678-UI-009 続きの読みが 500：画面全体は失敗にせず、今ある棒を残して表の下に失敗の行と「もう一度」。押すと同じ所から続く", async ({
  page,
}) => {
  let down = true;
  const w = await setup(page, daily(120), {
    answer: (q) =>
      q.get("cursor") !== null && down ? { status: 500, body: { error: "error", code: "INTERNAL" } } : undefined,
  });
  await openGantt(page);
  await clickMore(page);
  await expect(failLine(page)).toContainText("読み込めませんでした");
  await expect(more(page)).toHaveCount(0);
  await expect(bar(page, 1)).toBeVisible();
  await expect(count(page)).toContainText("120 件中 50 件を表示");
  down = false;
  await retry(page).click();
  await expect(count(page)).toContainText("120 件中 100 件を表示");
  await expect.poll(() => reads(w)).toEqual(["50:-", "50:g50", "50:g50"]);
});

test("K1678-UI-010 続きを読んでいる途中で帯を替える（自分だけ）：前の読みは止まり、新しい帯の 1 頁目だけになる（後から届いた前の続きを足さない）。30 秒のうちに戻れば読み直さず 50 行のまま", async ({
  page,
}) => {
  const hold = gate();
  const w = await setup(page, [...daily(120), ...[801, 802, 803].map((i) => g(i, { due: "2026-11-04", who: ME }))], {
    answer: async (q) => {
      if (q.get("cursor") !== null) await hold.wait;
      return undefined;
    },
  });
  const stopped = watchStopped(page);
  await openGantt(page);
  await clickMore(page);
  await expect.poll(() => reads(w)).toEqual(["50:-", "50:g50"]);
  await mineBtn(page).click();
  await expect(count(page)).toHaveText("3 件・2026/11/4〜2026/11/4");
  await expect.poll(() => stopped).toEqual(["50:g50"]);
  hold.open();
  await quietFor(page, 500);
  await expect(count(page)).toHaveText("3 件・2026/11/4〜2026/11/4");
  await expect(bar(page, 801)).toBeVisible();
  await mineBtn(page).click();
  await expect(count(page)).toContainText("123 件中 50 件を表示");
  await showMore(page);
  await expect(more(page)).toBeEnabled();
  await expect.poll(() => reads(w)).toEqual(["50:-", "50:g50", "50:-"]);
});

test("K1678-UI-011 続きを読んだ帯に戻った：30 秒のうちは読み直さず 100 行のまま。31 秒後に戻ると limit=100 で 1 回読み直し、行数は減らない", async ({
  page,
}) => {
  const w = await setup(page, [...daily(120), g(801, { due: "2026-11-04", who: ME })]);
  await openGantt(page);
  await clickMore(page);
  await expect(count(page)).toContainText("121 件中 100 件を表示");
  await mineBtn(page).click();
  await expect(count(page)).toContainText("1 件・");
  await mineBtn(page).click();
  await expect(count(page)).toContainText("121 件中 100 件を表示");
  await quietFor(page, 500);
  await expect.poll(() => reads(w)).toEqual(["50:-", "50:g50", "50:-"]);
  await mineBtn(page).click();
  await expect(count(page)).toContainText("1 件・");
  await page.clock.setFixedTime(new Date(Date.parse(NOW) + 31_000));
  await mineBtn(page).click();
  await expect.poll(() => reads(w)).toEqual(["50:-", "50:g50", "50:-", "100:-"]);
  await expect(count(page)).toContainText("121 件中 100 件を表示");
});

test("K1678-UI-012 続きを読んだ後に棒を動かす：手元の 100 行の分を 1 頁目から読み直す（limit=100 を 1 回）。答えを待つ間も棒は動かした先に見え、元の位置に戻らない。読み終わっても 100 行のまま", async ({
  page,
}) => {
  const hold = gate();
  const w = await setup(page, [mover(), ...daily(119, 1, 4)], {
    answer: async (q) => {
      if (q.get("limit") === "100") await hold.wait;
      return undefined;
    },
  });
  await openGantt(page);
  await clickMore(page);
  await expect(count(page)).toContainText("120 件中 100 件を表示");
  const x0 = await leftOf(bar(page, MOVER));
  await moveBar(page);
  await expect.poll(() => w.patches).toBe(1);
  await expect.poll(() => reads(w)).toEqual(["50:-", "50:g50", "100:-"]);
  await expect.poll(async () => (await leftOf(bar(page, MOVER))) - x0).toBeGreaterThan(4 * DAY);
  await expect(count(page)).toContainText("120 件中 100 件を表示");
  await showMore(page);
  await expectDisabled(more(page));
  hold.open();
  await showMore(page);
  await expect(more(page)).toBeEnabled();
  await expect(count(page)).toContainText("120 件中 100 件を表示");
  expect((await leftOf(bar(page, MOVER))) - x0).toBeGreaterThan(4 * DAY);
  await expect.poll(() => reads(w)).toEqual(["50:-", "50:g50", "100:-"]);
});

test("K1678-UI-013 「もっと見る」の答えを待つ間に棒を動かす：続きの読みは止まり、読み直しの答えだけになる。後から届いた続きの古い答えは使わない（棒は動かした先のまま・件数は読み直しの値）", async ({
  page,
}) => {
  const hold = gate();
  const w = await setup(page, [mover(), ...daily(119, 1, 4)], {
    answer: async (q) => {
      if (q.get("cursor") === "g50") await hold.wait;
      return undefined;
    },
  });
  const stopped = watchStopped(page);
  await openGantt(page);
  const x0 = await leftOf(bar(page, MOVER));
  await clickMore(page);
  await expect.poll(() => reads(w)).toEqual(["50:-", "50:g50"]);
  await moveBar(page);
  await expect.poll(() => reads(w)).toEqual(["50:-", "50:g50", "100:-"]);
  await expect.poll(() => stopped).toEqual(["50:g50"]);
  await expect(count(page)).toContainText("120 件中 100 件を表示");
  hold.open();
  await quietFor(page, 500);
  await expect(count(page)).toContainText("120 件中 100 件を表示");
  expect((await leftOf(bar(page, MOVER))) - x0).toBeGreaterThan(4 * DAY);
  await expect(page.getByText(STALE_NOTE)).toHaveCount(0);
  await expect(failLine(page)).toHaveCount(0);
});

test("K1678-UI-014 手元の範囲より後ろへ動いた棒：読み直した 100 行に入らないので消えるが、件数は変わらず、「帯に合わない」とも失敗とも言わない。「もっと見る」で続きを読むと動かした日付で出る", async ({
  page,
}) => {
  const rest = Array.from({ length: 149 }, (_, k) => g(1 + k, { due: "2026-11-06" }));
  const w = await setup(page, [mover(), ...rest]);
  await openGantt(page);
  await moveBar(page);
  await expect.poll(() => reads(w)).toEqual(["50:-", "100:-"]);
  await expect(count(page)).toContainText("150 件中 100 件を表示");
  await expect(bar(page, MOVER)).toHaveCount(0);
  await expect(page.getByText("帯に合わない")).toHaveCount(0);
  await expect(page.getByText(STALE_NOTE)).toHaveCount(0);
  await clickMore(page);
  await expect(count(page)).toContainText("150 件・");
  await scrollBody(page, { top: 100_000 });
  await expect(gridRow(page, MOVER)).toBeVisible();
  await expect(bar(page, MOVER)).toBeVisible();
});

test("K1678-UI-015 幅 1280：横に溢れない。「もっと見る」は表の下の真ん中（一覧と同じ .k-list-more）", async ({
  page,
}) => {
  await setup(page, daily(120));
  await openGantt(page, 1280);
  await showMore(page);
  await expect(more(page)).toBeVisible();
  expect(await overflowX(page)).toBe(0);
  const [card, body, btn] = [
    (await page.locator(".k-f7-gantt-card").boundingBox())!,
    (await page.locator(".k-f7-gantt-body").boundingBox())!,
    (await page.locator(".k-list-more button").boundingBox())!,
  ];
  expect(btn.y).toBeGreaterThanOrEqual(body.y + body.height);
  expect(Math.abs(btn.x + btn.width / 2 - (card.x + card.width / 2))).toBeLessThanOrEqual(2);
});

test("K1900-UI-005 「もっと見る」は開いた時には出ていない（下に固定しない）。本体を最後まで送ると本体のすぐ下に出る", async ({
  page,
}) => {
  await setup(page, daily(120));
  await openGantt(page);
  await expect(page.locator(".k-f7-gantt-body .wx-bar").first()).toBeVisible();
  await expect(more(page)).toHaveCount(0);
  await showMore(page);
  const [body, btn] = [(await page.locator(".k-f7-gantt-body").boundingBox())!, (await more(page).boundingBox())!];
  expect(btn.y).toBeGreaterThanOrEqual(body.y + body.height);
});

test("K1678-UI-016 幅 375：案内だけで、棒の口も期限なしの口も 0 回・「もっと見る」は無い", async ({ page }) => {
  const w = await setup(page, daily(120));
  await open(page, PATH, 375);
  await expect(page.getByText("スマホではガントを出しません。カレンダーか一覧で見てください")).toBeVisible();
  await quietFor(page, 500);
  expect(w.m.listCalls).toHaveLength(0);
  await expect(more(page)).toHaveCount(0);
});

test("K1678-UI-017 件名は親・子・絞り込みの外の親とも「番号 題名」（【親】は無い）。絞り込みの外の親は件数に入れず「60 件中 49 件を表示（ほかに絞り込みの外の親 1 件）」", async ({
  page,
}) => {
  const kids = Array.from({ length: 60 }, (_, k) => g(1 + k, { due: after(k), parent: 900 }));
  await setup(page, [g(900, { due: "2026-12-31", start: "2026-11-02" }), ...kids], {
    hits: (_q, all) => all.filter((r) => r.number !== "EG-900"),
  });
  await openGantt(page);
  await expect(count(page)).toContainText("60 件中 49 件を表示（ほかに絞り込みの外の親 1 件）・");
  await expect(gridRow(page, 900)).toContainText("EG-900 仕事 900");
  await expect(gridRow(page, 900)).toContainText("絞り込みの外");
  await expect(gridRow(page, 1)).toContainText("EG-1 仕事 1");
  await expect(page.locator(".k-f7-gantt-body").getByText("【親】")).toHaveCount(0);
  await clickMore(page);
  await expect(count(page)).toContainText("60 件（ほかに絞り込みの外の親 1 件）・");
});
