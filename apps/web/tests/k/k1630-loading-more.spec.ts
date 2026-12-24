// K-1630 の続き「読み込み中の表示の残りを全部そろえ、実画面の試験を全部の所に広げる」の画面の試験（実 Chrome）。
//   k1630-loading-boxes.spec.ts（窓・カレンダー・ガント）と k1576-loading-placement.spec.ts（頁の全部の道）が測っていない所を、
//   その画面を開いている前からの試験と同じ土台（口は網の手前で差し替え）で開き、読む口だけ答えずに止めて、同じ測り方（loading-kit.ts）で測る：
//     概要（f7-list-mock）・作る面の下書きを読む間と下書きの小窓（create-mock）・続けて裁くの面（approve-complete.harness）・
//     詳細の右のパネル「AI と話す」（ticket-talk-mock）・やり取りの欄（thread-mock）・やったこと（done-mock）・窓の左右の端（f7-list-mock）。
//   見ること（K-1576・K-1630 と同じ決まり）：
//     ・共通の部品（.k-page-loading-body）が出ている・置かれた所の幅いっぱい（差 1px 以内）・積み石と部品を通さない棒の箱が無い
//     ・上との間が ABOVE の中・左右の間が SIDE 以上・枠が二重でない
//     ・窓：読み込み中の棒の左右の端が、読み終えた詳細の列の左右の端と同じ（差 1px 以内）
//     ・やり取りの欄（頁のパネルの中・窓の区画の中）：読み込み中の棒の左右の端が、読み終えた後の中身（流れの箱 .k-talk-thread の内側）の左右の端と同じ（差 1px 以内）
//   固定の待ちは使わない。行 ID は 11_tickets/K-1630.md の表と 1 対 1。
import { expect, test, type Page } from "@playwright/test";
import { QUEUE, mockApi, openQueue, openTicket } from "../features/F5/approve-complete.harness";
import { draftRow, gate, loaded, mockCreate, openCreate, openDraft } from "./create-mock";
import { mockDone } from "./done-mock";
import { SALES, item, mockMine, ok } from "./f7-list-mock";
import { open as openList } from "./list-mock";
import { contentEdges, inkEdges, measureFrames, measureLoading, type Edges, type LoadingMeasure } from "./loading-kit";
import { TICKET, meta as talkMeta, mockThread, talkTab } from "./thread-mock";
import { aiRegion, aiTab, mockTicketTalk } from "./ticket-talk-mock";

/** K-1576 と同じ決まり（k1576-loading-placement.spec.ts の ABOVE・sideMin） */
const ABOVE = { min: 12, max: 24 } as const;
const sideMin = (width: number) => (width >= 768 ? 16 : 12);
const WIDTHS = [1440, 375] as const;
const MAIN = "#k-main";
const PEEK = '[role="dialog"].k-peek';
const DIALOG = ".k-dialog";
const FOCUS = ".k-more-focus-layer";
const AI_PANEL = ".k-room-panel";
const TALK = "#ticket-talk";
/** やり取りの流れの箱（読み終えた後・空・読めないときも同じ箱。やり取りの 1 件ずつはこの箱の内側の端から並ぶ） */
const TALK_FLOW = ".k-talk-thread";
/** 「AI と話す」のパネルの中の決まった間（room.css の .k-room-panel の gap＝--k-s-sm）。上の 1 行と中身（会話・知らせ・読み込み中）の間はどれもこの間で、
 *  読み終えた会話も同じ所から始まる。頁の枠の決まった間（12〜16）とは別の、パネルの決まり */
const AI_PANEL_GAP = 8;
/** 窓の左右を比べるときの画面の高さ：読み終えた詳細が窓の中で縦に溢れない高さ（溢れると縦の送りの棒の幅だけ列が動く台がある） */
const TALL = 2400;
const D1 = "0193c5a0-0000-7000-8000-00000000e630";
const NUMBER = "EG-101";
const PLACES = ["side", "center"] as const;
type PeekPlace = (typeof PLACES)[number];
const peekPath = (place: PeekPlace) => `/tickets?view=all&open=${NUMBER}${place === "center" ? "&peek=center" : ""}`;

/** 口の GET に答えない（読み込み中のまま）。GET のほかは前からの差し替えに渡す */
const never = (page: Page, rx: RegExp) =>
  page.route(rx, (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    // 答えない
  });

/** 口の GET を止めたり放したりする栓。close() の後の GET は open() まで答えない（放すと前からの差し替えに渡す）。止めた数を持つ */
async function valve(page: Page, rx: RegExp): Promise<{ close: () => void; open: () => void; count: () => number }> {
  let wait: Promise<void> | null = null;
  let release = () => {};
  let n = 0;
  await page.route(rx, async (route) => {
    if (route.request().method() !== "GET" || !wait) return route.fallback();
    n += 1;
    await wait;
    return route.fallback();
  });
  return {
    close: () => {
      n = 0;
      wait = new Promise<void>((r) => (release = r));
    },
    open: () => {
      release();
      wait = null;
    },
    count: () => n,
  };
}

/** 囲い root の中に読み込み中の部品が出て、位置が動かなくなるまで待ってから測る */
async function settle(page: Page, root: string): Promise<LoadingMeasure> {
  await expect(page.locator(`${root} .k-page-loading-body[aria-busy="true"]`).first()).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  let last = "";
  let m = await measureLoading(page, root);
  await expect
    .poll(async () => {
      const prev = last;
      m = await measureLoading(page, root);
      last = JSON.stringify(m);
      return prev === last;
    })
    .toBe(true);
  return m;
}

/** 読み込み中の棒の左右の端（ink）と、読み終えた後の中身の左右の端（col）が同じ（差 1px 以内） */
function sameEdges(where: string, ink: Edges | null, col: Edges | null): void {
  expect(ink, `${where}：読み込み中の棒を測れない`).not.toBeNull();
  expect(col, `${where}：読み終えた後の中身を測れない`).not.toBeNull();
  if (!ink || !col) return;
  expect(
    Math.abs(ink.left - col.left),
    `${where}：左の端がずれている（読み込み中 ${ink.left}・読み終えた後 ${col.left}）`,
  ).toBeLessThanOrEqual(1);
  expect(
    Math.abs(ink.right - col.right),
    `${where}：右の端がずれている（読み込み中 ${ink.right}・読み終えた後 ${col.right}）`,
  ).toBeLessThanOrEqual(1);
}

interface CheckOptions {
  /** 読み込み中の部品の数（決まっている所だけ） */
  only?: number;
  /** 上との間の下限（置く側の箱が自分の決まった間を持つ所だけ。既定は ABOVE.min） */
  aboveMin?: number;
}

/** 測った値が決まりの中かを見る（置かれ方は K-1576 と同じ決まり・枠の重なりは K-1630） */
async function check(page: Page, where: string, width: number, root: string, o: CheckOptions = {}): Promise<void> {
  const m = await settle(page, root);
  const aboveMin = o.aboveMin ?? ABOVE.min;
  expect(m.main, `${where}：測る囲い（${root}）が無い（いまの道 ${m.url}）`).toBe(true);
  expect(m.brand, `${where}：積み石を使っている`).toBe(0);
  expect(m.strayBoxes, `${where}：共通の部品（LoadingBody）を通さない棒の箱がある`).toBe(0);
  expect(m.bodies.length, `${where}：読み込み中の部品（.k-page-loading-body）が出ていない`).toBeGreaterThanOrEqual(1);
  if (o.only !== undefined) expect(m.bodies.length, `${where}：読み込み中の部品の数`).toBe(o.only);
  for (const [i, b] of m.bodies.entries()) {
    const at = `${where} の ${i + 1} つ目（${b.shape}・親 ${b.parent}）`;
    expect(Math.abs(b.slack), `${at}：置かれた所の幅いっぱいでない（差 ${b.slack}px）`).toBeLessThanOrEqual(1);
    expect(b.above, `${at}：上との間 ${b.above}px が狭い（上にくっつく）`).toBeGreaterThanOrEqual(aboveMin);
    expect(b.above, `${at}：上との間 ${b.above}px が広い`).toBeLessThanOrEqual(ABOVE.max);
    expect(b.left, `${at}：左との間 ${b.left}px が狭い（端にくっつく）`).toBeGreaterThanOrEqual(sideMin(width));
    expect(b.right, `${at}：右との間 ${b.right}px が狭い（端にくっつく）`).toBeGreaterThanOrEqual(sideMin(width));
  }
  const frames = await measureFrames(page, root);
  expect(frames.length, `${where}：枠を読んだ部品の数`).toBe(m.bodies.length);
  for (const [i, f] of frames.entries())
    expect(
      f.framed && f.holders.length > 0,
      `${where} の ${i + 1} つ目：枠が二重（棒の箱が枠線を持ち、置く側 ${f.holders.join("・")} も枠線を持つ）`,
    ).toBe(false);
}

test.describe("K-1630 頁の中の残りの所の読み込み中の置かれ方", () => {
  test("K1630-UI-005 概要（/tickets?view=overview）で概要の口を待つ間：幅 1440・375 で、共通の部品が幅いっぱい・上と左右にくっつかない・枠が二重でない", async ({
    page,
  }) => {
    await mockMine(page);
    await never(page, /\/api\/v1\/scopes\/[^/]+\/overview$/);
    for (const width of WIDTHS) {
      await openList(page, `/tickets?view=overview&scope=${SALES}`, width);
      await expect(page.getByRole("navigation", { name: "チケットの見え方" })).toBeVisible();
      await check(page, `概要 幅 ${width}`, width, MAIN, { only: 1 });
    }
  });

  test("K1630-UI-006 作る面で下書きを読む間（/tickets?new=1&draft=…）：幅 1440・375 で、帯のすぐ下の共通の部品が幅いっぱい・帯と左右の端にくっつかない", async ({
    page,
  }) => {
    const slow = gate();
    await mockCreate(page, { holdDrafts: slow.wait, drafts: [draftRow(D1, { title: "続きの題名" })] });
    for (const width of WIDTHS) {
      await openDraft(page, D1, width);
      await expect(page.locator("header.k-page-head h1")).toHaveText("チケットを作る");
      await expect(page.locator('.k-create-wrap .k-page-loading-body[aria-busy="true"]')).toHaveCount(1);
      await check(page, `作る面（下書きを読む間）幅 ${width}`, width, MAIN, { only: 1 });
    }
  });

  test("K1630-UI-012 やったこと（/ai/done）でやったことの口を待つ間：幅 1440・375 で、箱の中の共通の部品が幅いっぱい・道具の帯と箱の枠線にくっつかない・枠が二重でない（棒の箱 3 は枠線を持たない）", async ({
    page,
  }) => {
    await mockDone(page);
    await never(page, /\/api\/v1\/clones\/me\/activity/);
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: width < 768 ? 812 : 900 });
      await page.goto("/ai/done");
      await expect(page.getByRole("heading", { level: 1, name: "高本のAI", exact: true })).toBeVisible();
      await expect(page.locator(`${MAIN} .k-room-flush .k-page-loading-body .k-skel-box`)).toHaveCount(3);
      await check(page, `やったこと 幅 ${width}`, width, MAIN, { only: 1 });
    }
  });
});

test.describe("K-1630 小窓・全画面の面・パネルの中の読み込み中の置かれ方", () => {
  test("K1630-UI-007 下書きの小窓で一覧を読み直す間（読めなかった後の［もう一度］）：幅 1440・375 で、小窓の本文の共通の部品が幅いっぱい・頭と左右の端にくっつかない", async ({
    page,
  }) => {
    await mockCreate(page, { drafts: [] });
    let gets = 0;
    await page.route(/\/api\/v1\/me\/ticket-drafts$/, (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      gets += 1;
      // 1 回目は読めない（小窓に［もう一度］が出る）・2 回目からは答えない（読み込み中のまま）
      if (gets === 1)
        return route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "x" }) });
    });
    const dlg = page.getByRole("dialog", { name: "下書き", exact: true });
    for (const width of WIDTHS) {
      gets = 0;
      await openCreate(page, width);
      await loaded(page);
      await page.locator("header.k-page-head [data-part='drafts-open']").click();
      await expect(dlg).toContainText("下書きを読み込めませんでした");
      await dlg.getByRole("button", { name: "もう一度", exact: true }).click();
      await check(page, `下書きの小窓 幅 ${width}`, width, DIALOG, { only: 1 });
    }
  });

  for (const stage of ["list", "card"] as const)
    test(`K1630-UI-008 続けて裁くの面（${stage === "list" ? "並びを読む間" : "1 件の中身を読む間"}）：幅 1440・375 で、共通の部品が幅いっぱい・頭（カードの中は上の行）と左右の端にくっつかない・枠が二重でない`, async ({
      page,
    }) => {
      const m = await mockApi(page);
      // 一覧の画面を開き終えてから止める（開く前に止めると、一覧の最初の読み込みが終わらない）
      let held = false;
      const rows = () => {
        const data = QUEUE();
        return {
          status: 200,
          body: {
            data,
            meta: { limit: 20, counts: { total: data.length, artifact: data.length, handover: 0 } },
          },
        };
      };
      const detail = m.on.detail;
      m.on.queue = (req) =>
        held && stage === "list" && new URL(req.url()).searchParams.get("kind") === "artifact"
          ? new Promise<never>(() => {})
          : rows();
      m.on.detail = (req) => (held && stage === "card" ? new Promise<never>(() => {}) : detail(req));
      for (const width of WIDTHS) {
        held = false;
        await openQueue(page, width);
        held = true;
        await page
          .locator("header.k-ap-head")
          .getByRole("button", { name: /^続けて裁く（\d+ 件）$/ })
          .click();
        const focus = page.getByRole("dialog", { name: "続けて裁く", exact: true });
        await expect(focus).toBeVisible();
        if (stage === "card")
          await expect(focus.getByRole("region", { name: "いま決めるもの", exact: true })).toBeVisible();
        await check(page, `続けて裁く（${stage}）幅 ${width}`, width, FOCUS, { only: 1 });
      }
    });

  test("K1630-UI-009 詳細の右のパネル「AI と話す」で会話を読む間：幅 1440・375 で、パネルの中の共通の部品が幅いっぱい・上の 1 行（パネルの決まった間 8 以上）と左右の端にくっつかない", async ({
    page,
  }) => {
    await mockTicketTalk(page);
    await never(page, new RegExp(`/api/v1/tickets/${TICKET}/agent-session$`));
    for (const width of WIDTHS) {
      await openTicket(page, width);
      await aiTab(page).click();
      await expect(aiRegion(page)).toBeVisible();
      await check(page, `AI と話す 幅 ${width}`, width, AI_PANEL, { only: 1, aboveMin: AI_PANEL_GAP });
    }
  });

  test("K1630-UI-010 やり取りの欄でやり取りの口を待つ間：幅 1440・375 で、絞る帯のすぐ下の共通の部品（字だけの「読み込んでいます」ではない）が幅いっぱい・帯と左右の端にくっつかない。読み込み中の棒の左右の端＝読み終えた後のやり取りの左右の端（差 1px 以内）", async ({
    page,
  }) => {
    await mockThread(page);
    // 止めている間は答えない・放すと前からの差し替え（mockThread の見本のやり取り）が答える
    const talk = await valve(page, new RegExp(`/api/v1/tickets/${TICKET}/timeline(\\?|$)`));
    for (const width of WIDTHS) {
      talk.close();
      await openTicket(page, width);
      // 広い幅は右のパネルのタブ「やり取り」（開いたときの今いるタブ）。今いるタブでなければ押す
      const tab = talkTab(page);
      if ((await tab.isVisible()) && (await tab.getAttribute("aria-current")) !== "page") await tab.click();
      await expect(page.locator(TALK)).toBeVisible();
      await expect(page.locator(`${TALK} .k-talk-center`)).toHaveCount(0);
      await check(page, `やり取りの欄 幅 ${width}`, width, TALK, { only: 1 });
      // 左右の端を比べる間は、読み終えた頁が縦に溢れない高さにする（溢れると縦の送りの棒の幅だけ列が動く台がある）
      await page.setViewportSize({ width, height: TALL });
      await settle(page, TALK);
      const ink = await inkEdges(page, TALK);
      talk.open();
      await expect(page.locator(`${TALK} .k-page-loading-body`)).toHaveCount(0);
      await expect(page.locator(`${TALK} ${TALK_FLOW}[role="feed"]`)).toBeVisible();
      sameEdges(`やり取りの欄（頁のパネル）幅 ${width}`, ink, await contentEdges(page, `${TALK} ${TALK_FLOW}`));
    }
  });
});

test.describe("K-1630 窓の読み込み中の左右の位置", () => {
  for (const place of PLACES)
    test(`K1630-UI-011 ${place === "side" ? "右の窓" : "中央の窓"}：読み込み中の棒の左右の端が、読み終えた詳細の列（article.k-nticket の中身）の左右の端と同じ（番号を引く間・詳細を読む間 × 幅 1440・375・差 1px 以内）`, async ({
      page,
    }) => {
      // 番号を引く口（一覧の口 q=<番号>）には、その番号の 1 行だけを答える（詳細の口の答えと同じ番号・list-mock）
      await mockMine(page, {
        reply: (q) => (q.get("q") === NUMBER ? ok([item(1)], { next_cursor: null }) : undefined),
      });
      const list = await valve(page, /\/api\/v1\/tickets(\?|$)/);
      const detail = await valve(page, /\/api\/v1\/tickets\/[^/?]+(\?|$)/);
      for (const stage of ["lookup", "detail"] as const)
        for (const width of WIDTHS) {
          const where = `窓 ${place}（${stage === "lookup" ? "番号を引く間" : "詳細を読む間"}）幅 ${width}`;
          const held = stage === "lookup" ? list : detail;
          await page.setViewportSize({ width, height: TALL });
          held.close();
          await page.goto(peekPath(place));
          await expect(page.locator(PEEK)).toHaveAttribute("data-place", place);
          // 止めた口を呼んだ後の読み込み中を測る（詳細を読む間は、番号を引き終えて詳細の口を呼んだ後）
          await expect.poll(() => held.count(), where).toBeGreaterThan(0);
          await settle(page, PEEK);
          const ink = await inkEdges(page, PEEK);
          held.open();
          const column = `${PEEK} article.k-nticket`;
          await expect(page.locator(column)).toBeVisible();
          await expect(page.locator(`${PEEK} .k-page-loading-body`)).toHaveCount(0);
          const col = await contentEdges(page, column);
          expect(ink, `${where}：読み込み中の棒を測れない`).not.toBeNull();
          expect(col, `${where}：読み終えた詳細の列を測れない`).not.toBeNull();
          if (!ink || !col) return;
          expect(
            Math.abs(ink.left - col.left),
            `${where}：左の端がずれている（読み込み中 ${ink.left}・読み終えた後 ${col.left}）`,
          ).toBeLessThanOrEqual(1);
          expect(
            Math.abs(ink.right - col.right),
            `${where}：右の端がずれている（読み込み中 ${ink.right}・読み終えた後 ${col.right}）`,
          ).toBeLessThanOrEqual(1);
        }
    });
});

test.describe("K-1630 窓の中のやり取りの欄の読み込み中の左右の位置", () => {
  for (const place of PLACES)
    test(`K1630-UI-013 ${place === "side" ? "右の窓" : "中央の窓"}の本文の下のやり取りの区画でやり取りの口を待つ間：幅 1440・375 で、共通の部品が 1 つ・読み込み中の棒の左右の端が、読み終えた後の中身（流れの箱 .k-talk-thread の内側）の左右の端と同じ（差 1px 以内）`, async ({
      page,
    }) => {
      await mockMine(page, {
        reply: (q) => (q.get("q") === NUMBER ? ok([item(1)], { next_cursor: null }) : undefined),
      });
      // やり取りの口：放した後は 0 件を答える（流れの箱は 0 件でも同じ箱・同じ余白）。後に足した差し替えが先に当たるので、答える方を先に置く
      const timeline = /\/api\/v1\/tickets\/[^/?]+\/timeline(\?|$)/;
      await page.route(timeline, (route) => {
        if (route.request().method() !== "GET") return route.fallback();
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ data: [], meta: talkMeta() }),
        });
      });
      const talk = await valve(page, timeline);
      const root = `${PEEK} ${TALK}`;
      for (const width of WIDTHS) {
        const where = `窓 ${place} のやり取りの区画 幅 ${width}`;
        await page.setViewportSize({ width, height: TALL });
        talk.close();
        await page.goto(peekPath(place));
        await expect(page.locator(PEEK)).toHaveAttribute("data-place", place);
        await expect(page.locator(`${PEEK} article.k-nticket`)).toBeVisible();
        await expect.poll(() => talk.count(), where).toBeGreaterThan(0);
        const m = await settle(page, root);
        expect(m.bodies.length, `${where}：読み込み中の部品の数`).toBe(1);
        const ink = await inkEdges(page, root);
        talk.open();
        await expect(page.locator(`${root} .k-page-loading-body`)).toHaveCount(0);
        await expect(page.locator(`${root} ${TALK_FLOW}`)).toBeVisible();
        sameEdges(where, ink, await contentEdges(page, `${root} ${TALK_FLOW}`));
      }
    });
});
