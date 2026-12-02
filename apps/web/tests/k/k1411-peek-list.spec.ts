// K-1411「一覧・自分に関わるもの・グループの一覧でチケットを押すと ① 右の窓 → ② 中央の窓 → ③ 詳細の頁（R6・R11）」の画面の試験（実 Chrome・実装より先に積む）。
//   正のモック：/dev/mock/v104-detail の v104-peek-mine・v104-peek-all・v104-peek-center・v104-page・v104-list（部品は K-1410 が運ぶ features/F4/ticket-peek）。
//   K-252 の横の詳細（幅 1024 以上で表の右に幅 400・列 5・メニュー 56・1023 以下は /tickets/<id> へ移る・D-128.165・D-128.14）を置き換える：
//   どの幅でも行を押すと移らずに ① が一覧の上に重なり、URL は今の問い合わせに open=<番号>（push）。「中央で開く」で ② は peek=center（replace）。
//   × と Esc と窓の外で閉じると open と peek だけが外れ、位置・絞り・選んだ列はそのまま。中身は詳細の横の形（ticket-detail.tsx の layout="side"）。
//   口は網の手前で差し替える（tests/k/list-mock.ts）。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Page } from "@playwright/test";
import { idOf, item, items, mockList, ok, open, rowsOf, SALES, table } from "./list-mock";
import {
  closeBtn,
  expandBtn,
  expectClosed,
  expectPeek,
  moveLink,
  overflowX,
  peek,
  queryOf,
  rectOf,
  scrollInside,
} from "./peek-kit";
import { MATCH_WIDTHS, matchMock } from "./stage2-match";
import { expectArrived } from "../_lib/arrive";
import type { FidelityPair } from "../../../../scripts/ci/fidelity_compare.mjs";

const ALL = "/tickets?view=all&sort=-due_on";
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const title = (page: Page) => peek(page).getByRole("heading", { level: 2 });
const nav = (page: Page) => page.getByRole("navigation", { name: "メニュー", exact: true });
const detailCalls = (m: { otherCalls: string[] }, i: number) =>
  m.otherCalls.filter((c) => c === `GET /api/v1/tickets/${idOf(i)}`).length;
const rowLink = (page: Page, i: number) =>
  rowsOf(page)
    .nth(i - 1)
    .getByRole("link", { name: `チケット ${i}` });

/** 表の祖先と頁の、縦に回った量（閉じた後に位置が残るかを見る） */
const scrolls = (page: Page) =>
  table(page).evaluate((t) => {
    const out: number[] = [(document.scrollingElement ?? document.documentElement).scrollTop];
    for (let e: HTMLElement | null = t.parentElement; e; e = e.parentElement) out.push(e.scrollTop);
    return out;
  });

const PAIRS: FidelityPair[] = [
  ["peek", ".k-peek", ["width", "height", "x", "y", "background-color", "border-top-left-radius"]],
  ["backdrop", ".k-peek-backdrop", ["width", "height", "background-color"]],
  ["head", ".k-peek-head", ["width", "height", "x", "y", "border-bottom-color"]],
  ["act", ".k-peek-head .k-peek-act", ["x", "y", "height", "font-size", "color", "texts"]],
  ["close", '.k-peek-head .k-peek-icon[aria-label="閉じる"]', ["x", "y", "width", "height", "color"]],
  ["more", '.k-peek-head .k-peek-icon[aria-label="ほかの操作"]', ["x", "y", "width", "height", "opacity"]],
  ["title", ".k-peek .k-list-detail-title", ["x", "font-size", "font-weight", "line-height"]],
].map(([role, sel, props]) => ({
  name: String(role),
  role: String(role),
  canvas: String(sel),
  app: String(sel),
  props: props as string[],
}));

// ---- ① 右の窓（入口ごと） ----

for (const [row, path, label] of [
  ["K1411-UI-001", ALL, "一覧"],
  ["K1411-UI-002", "/tickets", "自分に関わるもの"],
  ["K1411-UI-003", `/tickets?scope=${SALES}`, "グループの一覧"],
] as const)
  test(`${row} ${label}（${path}）で幅 1440 の行の題名を押す：移らずに ① 右の窓が一覧の上に重なる・URL は元の問い合わせに open=EG-101・表の列とメニューの幅は変わらない・h1 は一覧の 1 つ・窓の h2 は題名`, async ({
    page,
  }) => {
    await mockList(page);
    await open(page, path);
    const cols = await table(page).getByRole("columnheader").count();
    const navW = (await rectOf(nav(page))).w;
    await rowLink(page, 1).click();
    await expectArrived(page, new RegExp(`${esc(path)}${path.includes("?") ? "&" : "\\?"}open=EG-101$`));
    await expectPeek(page, "side");
    await expect(title(page)).toHaveText("チケット 1");
    expect(await table(page).getByRole("columnheader").count()).toBe(cols);
    expect((await rectOf(nav(page))).w).toBe(navW);
    await expect(page.locator("h1")).toHaveCount(1);
    if (path === "/tickets") await expect(page.locator("aside.k-list-side")).toHaveCount(1);
  });

test("K1411-UI-004 幅 375・768・1023 で行を押す：/tickets/<id> へ移らず、同じ ① 右の窓（375 は全幅）が開く。番号のリンクを押しても同じ", async ({
  page,
}) => {
  await mockList(page);
  for (const w of [375, 768, 1023] as const) {
    await open(page, ALL, w);
    await rowsOf(page).first().getByRole("link", { name: "EG-101" }).click();
    await expectPeek(page, "side");
    expect(new URL(page.url()).pathname).toBe("/tickets");
    expect(queryOf(page).get("open")).toBe("EG-101");
    if (w === 375) expect(Math.round((await rectOf(peek(page))).w)).toBe(375);
  }
});

// ---- ② 中央の窓 → ③ 詳細の頁 ----

test("K1411-UI-005 ① の「中央で開く」：② 中央の窓に替わり URL に peek=center（積まない：戻る 1 回で一覧に戻る）。詳細の口は開いた時の 1 回のまま。「このチケットに移動する」は /tickets/<id>", async ({
  page,
}) => {
  const m = await mockList(page);
  await open(page, ALL);
  await rowLink(page, 1).click();
  await expect(title(page)).toHaveText("チケット 1");
  await expandBtn(page).click();
  await expectPeek(page, "center");
  await expectArrived(page, new RegExp(`${esc(ALL)}&open=EG-101&peek=center$`));
  await expect(title(page)).toHaveText("チケット 1");
  expect(detailCalls(m, 1)).toBe(1);
  await expect(moveLink(page)).toHaveAttribute("href", `/tickets/${idOf(1)}`);
  await page.goBack();
  await expectArrived(page, new RegExp(`${esc(ALL)}$`));
  await expectClosed(page);
});

test("K1411-UI-006 ② の「このチケットに移動する」を押す：/tickets/<id> に移り、詳細の頁の h1 は題名・窓は無い", async ({
  page,
}) => {
  await mockList(page);
  await open(page, ALL);
  await rowLink(page, 1).click();
  await expandBtn(page).click();
  await expectPeek(page, "center");
  await moveLink(page).click();
  await expectArrived(page, new RegExp(`/tickets/${idOf(1)}$`));
  await expect(page.getByRole("heading", { level: 1, name: "チケット 1" })).toBeVisible();
  await expectClosed(page);
});

// ---- 閉じる ----

for (const [row, how] of [
  ["K1411-UI-007", "×"],
  ["K1411-UI-008", "Esc"],
  ["K1411-UI-009", "窓の外"],
] as const)
  test(`${row} ${how} で閉じる（① と ②）：URL は open と peek だけが外れて元の問い合わせに戻り、一覧の縦の位置はそのまま・焦点は押した行の題名へ。閉じた後に戻るを押しても窓は開き直らない`, async ({
    page,
  }) => {
    await mockList(page, { list: () => ok(items(50), { next_cursor: null }) });
    for (const center of [false, true]) {
      await open(page, ALL);
      await rowsOf(page).nth(29).scrollIntoViewIfNeeded();
      const before = await scrolls(page);
      await rowLink(page, 30).click();
      await expectPeek(page, "side");
      if (center) {
        await expandBtn(page).click();
        await expectPeek(page, "center");
      }
      if (how === "×") await closeBtn(page).click();
      else if (how === "Esc") await page.keyboard.press("Escape");
      else await page.mouse.click(5, 450);
      await expectClosed(page);
      await expectArrived(page, new RegExp(`${esc(ALL)}$`));
      expect(await scrolls(page)).toEqual(before);
      await expect.poll(() => rowLink(page, 30).evaluate((e) => e === document.activeElement)).toBe(true);
      await page.goBack();
      await expectClosed(page);
    }
  });

test("K1411-UI-010 ブラウザの戻る：① を開いた後の戻るで窓が閉じて元の一覧（open なし）・進むで ① がまた開く", async ({
  page,
}) => {
  await mockList(page);
  await open(page, ALL);
  await rowLink(page, 1).click();
  await expectPeek(page, "side");
  await page.goBack();
  await expectArrived(page, new RegExp(`${esc(ALL)}$`));
  await expectClosed(page);
  await page.goForward();
  await expectArrived(page, new RegExp(`${esc(ALL)}&open=EG-101$`));
  await expectPeek(page, "side");
  await expect(title(page)).toHaveText("チケット 1");
});

// ---- 直に開く・見つからない ----

test("K1411-UI-011 ?open=EG-101 を直に開く（1440・375）：一覧の口を q=EG-101・view=all で引いて ① が開く。&peek=center つきなら ②。× で閉じると URL から open と peek が外れる（置き換え）", async ({
  page,
}) => {
  const m = await mockList(page, {
    list: (q) => (q.get("q") === "EG-101" ? ok([item(1)], { next_cursor: null }) : ok(items(3), { next_cursor: null })),
  });
  for (const w of [1440, 375] as const) {
    await open(page, `${ALL}&open=EG-101`, w);
    await expectPeek(page, "side");
    await expect(title(page)).toHaveText("チケット 1");
    expect(m.listCalls.some((q) => q.get("q") === "EG-101" && q.get("view") === "all")).toBe(true);
    await closeBtn(page).click();
    await expectClosed(page);
    await expectArrived(page, new RegExp(`${esc(ALL)}$`));
  }
  await open(page, `${ALL}&open=EG-101&peek=center`);
  await expectPeek(page, "center");
  await expect(title(page)).toHaveText("チケット 1");
});

test("K1411-UI-012 一覧に無い番号（?open=EG-999）：窓に「見つかりませんでした」（h2）・② にしても「このチケットに移動する」は出ない・詳細の口は呼ばない・背の一覧は 3 件", async ({
  page,
}) => {
  const m = await mockList(page, {
    list: (q) => (q.get("q") === "EG-999" ? ok([], { next_cursor: null }) : ok(items(3), { next_cursor: null })),
  });
  await open(page, `${ALL}&open=EG-999`);
  await expectPeek(page, "side");
  await expect(peek(page).getByRole("heading", { level: 2, name: /見つかりませんでした/ })).toBeVisible();
  await expandBtn(page).click();
  await expectPeek(page, "center");
  await expect(moveLink(page)).toHaveCount(0);
  expect(m.otherCalls.filter((c) => c.startsWith("GET /api/v1/tickets/"))).toEqual([]);
  await expect(rowsOf(page)).toHaveCount(3);
});

test("K1411-UI-013 一覧の口が uuid でない id を返した行を押す：窓に「見つかりませんでした」（h2）・h1 は一覧の 1 つ・詳細の口は呼ばない（D-129.42）", async ({
  page,
}) => {
  const m = await mockList(page, { list: () => ok([item(1, { id: "not-a-uuid" })], { next_cursor: null }) });
  await open(page, ALL);
  await rowLink(page, 1).click();
  await expect(peek(page).getByRole("heading", { level: 2, name: /見つかりませんでした/ })).toBeVisible();
  await expect(page.locator("h1")).toHaveCount(1);
  expect(m.otherCalls.filter((c) => c.includes("/api/v1/tickets/"))).toEqual([]);
});

// ---- 揺れ・守り ----

test("K1411-UI-014 題名を続けて 2 回押す（同じ描きの間に click が 2 つ届く）：窓は 1 つ・URL の open は 1 つ・積んだ履歴も 1 つ（戻る 1 回で一覧）。閉じて別の行を押すと窓の中身と open はその行（EG-102）に替わる", async ({
  page,
}) => {
  await mockList(page);
  await open(page, ALL);
  await rowLink(page, 1).evaluate((e) => {
    (e as HTMLElement).click();
    (e as HTMLElement).click();
  });
  await expectPeek(page, "side");
  await expect(peek(page)).toHaveCount(1);
  expect(queryOf(page).getAll("open")).toEqual(["EG-101"]);
  await page.goBack();
  await expectArrived(page, new RegExp(`${esc(ALL)}$`));
  await expectClosed(page);
  await rowLink(page, 2).click();
  await expect(title(page)).toHaveText("チケット 2");
  expect(queryOf(page).get("open")).toBe("EG-102");
});

test("K1411-UI-015 窓の中だけがスクロールする（実の一覧・① と ②）：本文を下へ回すと窓の中が動き、頁と背の一覧は動かない", async ({
  page,
}) => {
  await mockList(page, { list: () => ok(items(50), { next_cursor: null }) });
  await page.route(new RegExp(`/api/v1/tickets/${idOf(1)}$`), (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        data: {
          ticket: { id: idOf(1), number: "EG-101", title: "チケット 1", due_on: null, start_on: null, priority: "mid" },
          sections: [{ key: "purpose", label: "目的", body: { text: "長い本文の行\n".repeat(120) }, version: 1 }],
          kind: { name: "タスク" },
          stage: { name: "未着手" },
          assignee: { display_name: "高本" },
        },
      }),
    }),
  );
  await open(page, ALL);
  for (const center of [false, true]) {
    await rowLink(page, 1).click();
    if (center) await expandBtn(page).click();
    await expect(title(page)).toHaveText("チケット 1");
    const before = await scrolls(page);
    const s = await scrollInside(page);
    expect(s.inner).toBeGreaterThan(0);
    expect(await scrolls(page)).toEqual(before);
    expect(Math.round(s.headY1)).toBe(Math.round(s.headY0));
    await page.keyboard.press("Escape");
    await expectClosed(page);
  }
});

test("K1411-UI-016 幅 320・375・768・1024・1440 で ① と ② を開く：横溢れ 0・窓は画面の中", async ({ page }) => {
  test.setTimeout(120_000);
  await mockList(page, {
    list: (q) =>
      q.get("q") === "EG-101" ? ok([item(1)], { next_cursor: null }) : ok(items(10), { next_cursor: null }),
  });
  const bad: string[] = [];
  for (const w of [320, 375, 768, 1024, 1440] as const)
    for (const path of [`${ALL}&open=EG-101`, `${ALL}&open=EG-101&peek=center`]) {
      await open(page, path, w);
      await expect(title(page)).toHaveText("チケット 1");
      const o = await overflowX(page);
      if (o > 0) bad.push(`${path} 幅 ${w}：溢れ ${o}px`);
      const r = await rectOf(peek(page));
      if (r.x < 0 || r.right > w + 0.5) bad.push(`${path} 幅 ${w}：窓 ${r.x}〜${r.right}`);
    }
  expect(bad, bad.join("\n")).toEqual([]);
});

test("K1411-UI-017 口の数：行を押して ① を開くと詳細の口 1 回・実行の口 1 回。② にしても足さない。閉じても一覧の口を読み直さない", async ({
  page,
}) => {
  const m = await mockList(page);
  await open(page, ALL);
  await expect(rowsOf(page)).toHaveCount(3);
  const lists = m.listCalls.length;
  await rowLink(page, 1).click();
  await expect(title(page)).toHaveText("チケット 1");
  await expandBtn(page).click();
  await expectPeek(page, "center");
  await page.keyboard.press("Escape");
  await expectClosed(page);
  await expect.poll(() => detailCalls(m, 1)).toBe(1);
  expect(m.otherCalls.filter((c) => c === `GET /api/v1/tickets/${idOf(1)}/runs`)).toHaveLength(1);
  expect(m.listCalls.length).toBe(lists);
});

test("K1411-UI-018 前の横の詳細の形は残っていない：幅 1200 で行を押しても本文は分かれず（data-split なし・aside「チケットの詳細」なし）、表は 9 列のまま、左のメニューは畳まない（data-railed なし）", async ({
  page,
}) => {
  await mockList(page);
  await open(page, ALL, 1200);
  await rowLink(page, 1).click();
  await expectPeek(page, "side");
  await expect(page.locator(".k-list-body[data-split]")).toHaveCount(0);
  await expect(page.getByRole("complementary", { name: "チケットの詳細" })).toHaveCount(0);
  await expect(table(page).getByRole("columnheader")).toHaveCount(9);
  await expect(page.locator(".k-shell[data-railed]")).toHaveCount(0);
});

// ---- 見た目（モックと同じ） ----

for (const [row, id, path] of [
  ["K1411-UI-019", "v104-peek-all", `${ALL}&open=EG-101`],
  ["K1411-UI-020", "v104-peek-center", `${ALL}&open=EG-101&peek=center`],
  ["K1411-UI-021", "v104-peek-mine", "/tickets?open=EG-101"],
] as const)
  for (const w of MATCH_WIDTHS)
    test(`${row} ${id} とモックが同じ（窓・被せ・頭・題名・幅 ${w}）`, async ({ browser }) => {
      const { bad } = await matchMock(
        browser,
        id,
        w,
        async (page) => {
          await mockList(page, {
            list: (q) =>
              q.get("q") === "EG-101" ? ok([item(1)], { next_cursor: null }) : ok(items(3), { next_cursor: null }),
          });
          await open(page, path, w);
          await expect(title(page)).toHaveText("チケット 1");
        },
        { base: "/dev/mock/v104-detail", pairs: PAIRS },
      );
      expect(bad, bad.join("\n")).toEqual([]);
    });

test("K1411-UI-022 ③ の頁の頭は v104-page と同じ並び（種別の札・番号・題名の h1 が 1 つ）：② から移った /tickets/<id> で、窓の頭の字（中央で開く・このチケットに移動する）は残らない", async ({
  page,
}) => {
  await mockList(page);
  await open(page, `${ALL}&open=EG-101&peek=center`);
  await moveLink(page).click();
  await expectArrived(page, new RegExp(`/tickets/${idOf(1)}$`));
  await expect(page.locator("h1")).toHaveCount(1);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("チケット 1");
  await expect(page.getByText("このチケットに移動する", { exact: true })).toHaveCount(0);
  await expect(page.getByText("中央で開く", { exact: true })).toHaveCount(0);
});
