// v1.0.4 K-1448（R8・D-128.195）「ガントの上に、一覧と同じ検索条件の帯（FilterBand）を置く。頭の担当者の選びを外し、まとめ方を共通の選ぶ欄にする。
//   帯の条件を棒の読みと開始・期限が無いものの読みの両方に付ける」の画面の試験（実 Chrome・実装より先に積む）。
//   正のモック：/dev/mock/v104-controls/gantt-filter（写し .ticket-flow/out/v1.0.4/controls/shots/gantt-filter*）。
//   口は一覧の listTickets だけ（棒：fields=start_on・sort=due_on・limit=100・期間の窓 due_from は付けない〈K-1592〉／期限なし：due=none・done=false・limit=50）。帯の欄は K-1446 の URL の欄と言葉（q）。
//   網の手前で差し替える（f7-list-mock.ts の mockMine・priorities-mock.ts）。時計は 2026-11-02 月曜 10:00 日本時間に止める。固定の待ちは使わない。
//   テストはチケットを作る人が書き、実装する人は変えない
import { expect, test, type Page } from "@playwright/test";
import { expectArrived } from "../_lib/arrive";
import { kList, kPickMany } from "../_lib/kselect";
import { BAND_PAIRS, band, field, mineBtn, stageChip, wordBox } from "./band-kit";
import { quietFor } from "./kit";
import { KIND_QA, ME, SALES, STAGE_DOING, SUZUKI, TASK, item, mockMine, ok, queryOf } from "./f7-list-mock";
import { WIDTHS, open, overflowX } from "./list-mock";
import { mockPriorities } from "./priorities-mock";
import { MATCH_WIDTHS, matchMock } from "./stage2-match";

test.use({ timezoneId: "Asia/Tokyo" });

const NOW = "2026-11-02T10:00:00+09:00";
const PATH = `/tickets?view=gantt&scope=${SALES}`;
const listOf = (v: string | undefined) => new Set((v ?? "").split(",").filter(Boolean));
const tools = (p: Page) => p.getByRole("group", { name: "ガントの道具", exact: true });
const bar = (p: Page, number: string) => p.locator(".wx-bar").filter({ hasText: number });
const PHONE_NOTE = "スマホではガントを出しません。カレンダーか一覧で見てください";

interface G {
  bars: URLSearchParams[];
  /** 残りを完了で埋める読み（done=true・sort=due_on_desc・K-1592 のレビューの直し 2 回目）。棒の読み（bars）とは別に数える */
  fills: URLSearchParams[];
  none: URLSearchParams[];
  rows: () => Record<string, unknown>[];
  noneRows: () => Record<string, unknown>[];
  /** 書いた後の 1 行の読み直し（ids・K-1592）に返す行：日を入れた後の行（本物の口は書いた後の行を返す）。棒の読み（bars）には数えない */
  dated: Record<string, unknown>[];
  fail: number | null;
}
const t = (i: number, due: string | null, start: string | null = null) =>
  item(i, { number: `EG-${i}`, title: `チケット ${i}`, due_on: due, start_on: start });

async function setup(page: Page, o: Partial<Pick<G, "rows" | "noneRows">> = {}) {
  const g: G = {
    bars: [],
    fills: [],
    none: [],
    rows: o.rows ?? (() => [t(126, "2026-11-05", "2026-11-02"), t(127, "2026-11-10")]),
    noneRows: o.noneRows ?? (() => [t(150, null)]),
    dated: [],
    fail: null,
  };
  const m = await mockMine(page, {
    reply: (q) => {
      if (q.get("due") === "none") {
        g.none.push(q);
        return ok(g.noneRows(), { next_cursor: null });
      }
      const ids = q.get("ids");
      if (ids !== null) {
        const want = new Set(ids.split(","));
        return ok(
          g.dated.filter((r) => want.has(String(r["id"]))),
          { next_cursor: null },
        );
      }
      // 完了の読み：この作り物の行は棒の読みに全部返しているので、こちらは 0 件
      if (q.get("sort") === "due_on_desc") {
        g.fills.push(q);
        return ok([], { next_cursor: null });
      }
      g.bars.push(q);
      if (g.fail !== null) return { status: g.fail, body: { error: "error", code: "INTERNAL" } };
      return ok(g.rows(), { next_cursor: null });
    },
  });
  await mockPriorities(page);
  await page.clock.setFixedTime(new Date(NOW));
  return { g, m };
}
const lastOf = (xs: URLSearchParams[]) => queryOf(xs[xs.length - 1] ?? new URLSearchParams());
async function openGantt(page: Page, path = PATH, width = 1440) {
  await open(page, path, width);
  await expect(bar(page, "EG-126")).toBeVisible();
}

for (const w of MATCH_WIDTHS) {
  test(`K1448-UI-001 gantt-filter 幅 ${w}：ガントの上の帯（状態の札・項目名・選ぶ欄・自分だけ・言葉の欄）がモックと同じ（matchMock の bad が 0）`, async ({
    browser,
  }) => {
    const { bad } = await matchMock(
      browser,
      "gantt-filter",
      w,
      async (page) => {
        await setup(page);
        await open(page, PATH, w);
        await expect(band(page)).toBeVisible();
        await stageChip(page, "完了以外").click();
        await kPickMany(page, field(page, "種別"), ["タスク"]);
      },
      { pairs: BAND_PAIRS, base: "/dev/mock/v104-controls", blur: true },
    );
    expect(bad, bad.join("\n")).toEqual([]);
  });
}

test("K1448-UI-002 頭の道具：担当者の選びは無い（担当者は帯で選ぶ）。まとめ方は共通の選ぶ欄で、親子（選んだ形）・担当者・節目（押せない項目）", async ({
  page,
}) => {
  await setup(page);
  await openGantt(page);
  await expect(band(page)).toBeVisible();
  await expect(tools(page).getByRole("combobox", { name: "担当者" })).toHaveCount(0);
  await expect(tools(page).locator("select")).toHaveCount(0);
  const group = tools(page).getByRole("combobox", { name: "まとめ方", exact: true });
  await expect(group).toContainText("親子");
  await group.click();
  await expect(kList(page).getByRole("option")).toHaveText(["親子", "担当者", "マイルストーン"]);
  for (const name of ["担当者", "マイルストーン"])
    await expect(kList(page).getByRole("option", { name, exact: true }), name).toHaveAttribute("aria-disabled", "true");
  await page.keyboard.press("Escape");
  await expect(kList(page)).toBeHidden();
});

test("K1448-UI-003 帯で絞ると、棒の読みと開始・期限が無いものの読みの両方に同じ欄が付く：作業中 → 両方に stage_id（期限なしは due=none・done=false も）。完了以外・種別 2 つ・担当者 鈴木・優先度 低 → done=false・kind_ids・assignee_ids・priority（棒は fields=start_on・期限なしは due=none のまま）", async ({
  page,
}) => {
  const { g } = await setup(page);
  await openGantt(page);
  // 状態の札［作業中］：棒と期限なしの両方に stage_id（期限なしは due=none・done=false も付く）
  await stageChip(page, "作業中").click();
  await expect.poll(() => lastOf(g.bars)["stage_id"]).toBe(STAGE_DOING);
  await expect.poll(() => lastOf(g.none)).toMatchObject({ stage_id: STAGE_DOING, due: "none", done: "false" });
  await stageChip(page, "完了以外").click();
  await kPickMany(page, field(page, "種別"), ["タスク", "QA"]);
  await kPickMany(page, field(page, "担当者"), [/鈴木/]);
  await kPickMany(page, field(page, "優先度"), ["低"]);
  const want = { done: "false", assignee_ids: SUZUKI, priority: "low", scope_id: SALES };
  await expect.poll(() => lastOf(g.bars)).toMatchObject({ ...want, fields: "start_on", sort: "due_on" });
  await expect.poll(() => listOf(lastOf(g.bars)["kind_ids"])).toEqual(new Set([TASK, KIND_QA]));
  await expect.poll(() => lastOf(g.none)).toMatchObject({ ...want, due: "none" });
  await expect.poll(() => listOf(lastOf(g.none)["kind_ids"])).toEqual(new Set([TASK, KIND_QA]));
  await expect.poll(() => lastOf(g.bars)["assignee_id"]).toBeUndefined();
});

test("K1448-UI-004 読み直す範囲：帯を替えると棒と期限なしの両方を 1 回ずつ読み直す。目盛りを替える・「今日」を押すのはどちらも読み直さない（期間は出す物の開始から期限まで・前へ／次へは K-1592 で無くした）", async ({
  page,
}) => {
  const { g } = await setup(page);
  await openGantt(page);
  await expect.poll(() => g.bars.length).toBe(1);
  await expect.poll(() => g.none.length).toBe(1);
  await mineBtn(page).click();
  await expect.poll(() => g.bars.length).toBe(2);
  await expect.poll(() => g.none.length).toBe(2);
  await expect.poll(() => lastOf(g.none)["assignee_ids"]).toBe(ME);
  const seg = tools(page).getByRole("group", { name: "目盛り", exact: true });
  await seg.getByRole("button", { name: "週", exact: true }).click();
  await expect(seg.getByRole("button", { name: "週", exact: true })).toHaveAttribute("aria-pressed", "true");
  await tools(page).getByRole("button", { name: "今日", exact: true }).click();
  await expect(bar(page, "EG-126")).toBeVisible();
  // 来ないことを見る：押した後に少し待ってから数える（K-1592 のレビューの直し）
  await quietFor(page, 500);
  await expect.poll(() => g.bars.length).toBe(2);
  expect(lastOf(g.bars)["assignee_ids"]).toBe(ME);
  await expect.poll(() => g.none.length).toBe(2);
  // 完了の読みも帯ごとに 1 回ずつ（帯の欄が付く）で、目盛り・「今日」では増えない
  await expect.poll(() => g.fills.length).toBe(2);
  expect(lastOf(g.fills)).toMatchObject({ assignee_ids: ME, done: "true", sort: "due_on_desc" });
});

test("K1448-UI-005 言葉の欄：「請求」と打つと、打つのをやめてから棒と期限なしの読みに q＝請求（URL には載せない）", async ({
  page,
}) => {
  const { g } = await setup(page);
  await openGantt(page);
  await wordBox(page).fill("請求");
  await expect.poll(() => lastOf(g.bars)["q"]).toBe("請求");
  await expect.poll(() => lastOf(g.none)["q"]).toBe("請求");
  await expectArrived(page, (u) => !u.searchParams.has("q") && u.searchParams.get("view") === "gantt");
});

test("K1448-UI-006 帯の欄つきの URL を直に開く：最初の棒の読みと期限なしの読みから欄が付き（絞りなしを先に読まない）、帯が同じ値を指す", async ({
  page,
}) => {
  const { g } = await setup(page);
  await openGantt(page, `${PATH}&done=false&kind_ids=${TASK}&delegated=false`);
  await expect
    .poll(() => queryOf(g.bars[0] ?? new URLSearchParams()))
    .toMatchObject({ done: "false", kind_ids: TASK, delegated: "false" });
  await expect
    .poll(() => queryOf(g.none[0] ?? new URLSearchParams()))
    .toMatchObject({ done: "false", kind_ids: TASK, delegated: "false", due: "none" });
  await expect(stageChip(page, "完了以外")).toHaveAttribute("aria-pressed", "true");
  await expect(field(page, "種別")).toContainText("タスク");
  await expect(field(page, "AI に任せている")).toContainText("任せていない");
});

test("K1448-UI-007 帯で絞って 0 件：空の画面にせず、帯とガント（棒 0 本）を出したまま。絞りなしで 0 件なら空の画面で、その上に帯を出す", async ({
  page,
}) => {
  const { g } = await setup(page, { rows: () => [], noneRows: () => [] });
  await open(page, `${PATH}&assignee_ids=${SUZUKI}`);
  // 答えの後の印を先に待つ（読み込み中も道具は押せない形で出る・K-1406。読み込み中のボタンに数は無い）
  await expect.poll(() => g.bars.length).toBeGreaterThan(0);
  await expect.poll(() => g.none.length).toBeGreaterThan(0);
  // 答えが来た印は道具の「今日」が押せる形に戻ること。期限なしが 0 件ならボタンは出さない（K-1582）
  await expect(tools(page).getByRole("button", { name: "今日", exact: true })).toBeEnabled();
  await expect(tools(page).getByRole("button", { name: /^期限なし/ })).toHaveCount(0);
  await expect(page.locator(".k-f7-overview-empty")).toHaveCount(0);
  await expect(band(page)).toBeVisible();
  const p2 = await page.context().newPage();
  await setup(p2, { rows: () => [], noneRows: () => [] });
  await open(p2, PATH);
  await expect(p2.locator(".k-f7-overview-empty")).toBeVisible();
  await expect(band(p2)).toBeVisible();
  await expect(tools(p2)).toHaveCount(0);
});

test("K1448-UI-008 棒の読みが 500：正本の「読み込めませんでした。」と「もう一度」の上に帯を出したまま。帯を替えると読み直し、答えが来れば棒が出る", async ({
  page,
}) => {
  const { g } = await setup(page);
  g.fail = 500;
  await open(page, PATH);
  await expect(page.getByText("読み込めませんでした。")).toBeVisible();
  await expect(band(page)).toBeVisible();
  g.fail = null;
  await mineBtn(page).click();
  await expect(bar(page, "EG-126")).toBeVisible();
  await expect.poll(() => lastOf(g.bars)["assignee_ids"]).toBe(ME);
});

test("K1448-UI-009 スマホ（幅 375）：帯と「スマホではガントを出しません…」の一言を出す。帯を替えても一覧の口は呼ばない（URL だけ替わる）", async ({
  page,
}) => {
  const { m } = await setup(page);
  await open(page, PATH, 375);
  await expect(band(page)).toBeVisible();
  await expect(page.getByText(PHONE_NOTE, { exact: true })).toBeVisible();
  await mineBtn(page).click();
  await expectArrived(page, (u) => u.searchParams.get("assignee_ids") === ME);
  await expect.poll(() => m.listCalls.length).toBe(0);
});

test("K1448-UI-010 幅 320・375・768・1024・1440：帯を出したガントで横溢れ 0（ガントは中でスクロール）。768 以上は帯がガントの道具より上", async ({
  page,
}) => {
  await setup(page);
  for (const w of WIDTHS) {
    await open(page, PATH, w);
    await expect(band(page)).toBeVisible();
    if (w >= 768) await expect(bar(page, "EG-126")).toBeVisible();
    expect(await overflowX(page), `幅 ${w}`).toBe(0);
    if (w < 768) continue;
    const b = await band(page).boundingBox();
    const tl = await tools(page).boundingBox();
    expect(b && tl && b.y + b.height <= tl.y, `幅 ${w} 帯が道具より上`).toBe(true);
  }
});

test("K1448-UI-011 日を入れて期限なしから外した行は、帯を替えて期限なしを読み直しても戻らない。日を入れた棒（placed）は帯を替えたら消し、棒は新しい答えだけ：EG-150 に日を入れる（PATCH 成功・EG-150 の棒が出る）→ 帯の担当者で［鈴木］を選ぶ → 期限なしの口は読み直す（答えにまだ EG-150 が在る）が、「期限なし」の数は 0 件でボタンは出ず（K-1582）、小窓の行にも EG-150 は出ない。棒の口も assignee_ids＝鈴木で読み直し、その答え（EG-128 が出る）に無い EG-150 の棒は 0 件", async ({
  page,
}) => {
  const { g } = await setup(page);
  await page.route(/\/api\/v1\/tickets\/[^/]+$/, async (route) => {
    if (route.request().method() !== "PATCH") return route.fallback();
    // 書けた行：1 行の読み直し（ids）はこの行を返す（本物の口と同じ・K-1592）
    g.dated = [t(150, "2026-11-12")];
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ data: { changed: true } }),
    });
  });
  await openGantt(page);
  await tools(page).getByRole("button", { name: "期限なし 1 件", exact: true }).click();
  await page.getByRole("button", { name: "EG-150 に日を入れる", exact: true }).click();
  const d = page.getByRole("dialog", { name: "期限を決めますか", exact: true });
  await d.getByRole("textbox", { name: "期限", exact: true }).fill("2026-11-12");
  await d.getByRole("textbox", { name: "理由", exact: true }).fill("来期の提案日を決めた");
  await d.getByRole("button", { name: "11/12 にする", exact: true }).click();
  await expect(d).toHaveCount(0);
  await expect(bar(page, "EG-150")).toBeVisible();
  const before = g.none.length;
  // 鈴木の答え：EG-150（担当 高本）は無く、前の答えに無い EG-128 が在る（答えが来た印）
  g.rows = () => [t(126, "2026-11-05", "2026-11-02"), t(128, "2026-11-06")];
  await kPickMany(page, field(page, "担当者"), [/鈴木/]);
  await expect.poll(() => g.none.length).toBe(before + 1);
  await expect.poll(() => lastOf(g.none)["assignee_ids"]).toBe(SUZUKI);
  await expect.poll(() => lastOf(g.bars)["assignee_ids"]).toBe(SUZUKI);
  // 期限なしが 0 件ならボタンは出さない（K-1582）
  await expect(tools(page).getByRole("button", { name: /^期限なし/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "EG-150 に日を入れる", exact: true })).toHaveCount(0);
  await expect(bar(page, "EG-128")).toBeVisible();
  await expect(bar(page, "EG-150")).toHaveCount(0);
});

for (const w of [375, 768, 1440] as const)
  test(`K1448-UI-012 横の溢れを数で測る（幅 ${w}・帯で［自分だけ］を選んだ形）：頁の document.documentElement.scrollWidth − clientWidth が 0`, async ({
    page,
  }) => {
    await setup(page);
    await open(page, PATH, w);
    await expect(band(page)).toBeVisible();
    await mineBtn(page).click();
    await expectArrived(page, (u) => u.searchParams.get("assignee_ids") === ME);
    if (w >= 768) await expect(bar(page, "EG-126")).toBeVisible();
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(over, `幅 ${w} の横の溢れ（px）`).toBe(0);
  });
