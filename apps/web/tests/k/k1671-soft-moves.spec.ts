// K-1671「アプリの中の移りで頁を丸ごと読み直さない・隠れている間は見に行かない」の画面の試験（実 Chrome）。行 ID は 11_tickets/K-1671.md の表と 1 対 1。
//   丸ごと読み直したかは、頁（window）に置いた印が移った後も残るかで見る（読み直すと消える）。外枠の口 getShell の回数は網の手前で数える。
//   画面の見え隠れは、document.visibilityState を差し替えて visibilitychange を送る。固定の待ちは「来ないこと」を見る時だけ（quietFor）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Page, type Route } from "@playwright/test";
import { loginAs } from "../_lib/api";
import { expectArrived } from "../_lib/arrive";
import {
  A_INLINE,
  A_OPEN,
  QUEUE,
  TICKET,
  bandOf,
  menuCount,
  mockApi,
  openQueue,
  openTicketSettled,
  rowOf,
  ticketOf,
} from "../features/F5/approve-complete.harness";
import { approveVia } from "./approve-modal";
import { ok, person, type Reply } from "./credentials-mock";
import { quietFor, settledOn } from "./kit";
import { mockRoom, openRoom } from "./room-mock";
import { GROUP_SALES, shellReply } from "./shell-answer";
import { C1, LIST_MSGS, mockTalk, msgOf, view } from "./talk-mock";

test.use({ timezoneId: "Asia/Tokyo" });

const mark = (page: Page) => page.evaluate(() => void ((window as unknown as Record<string, unknown>)["__k1671"] = 1));
/** 印が残っている＝頁を丸ごと読み直していない */
const kept = (page: Page) => page.evaluate(() => (window as unknown as Record<string, unknown>)["__k1671"] === 1);
const show = (page: Page, v: "visible" | "hidden") =>
  page.evaluate((state) => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
    document.dispatchEvent(new Event("visibilitychange"));
  }, v);
/** 外枠の口に飛んだ数 */
function countShell(page: Page): { n: number } {
  const c = { n: 0 };
  page.on("request", (r) => {
    if (new URL(r.url()).pathname === "/api/v1/shell") c.n += 1;
  });
  return c;
}

// ---------------------------------------------------------------- 承認待ち
const T133 = "11 月分の請求書を送る";
for (const [id, name, press] of [
  ["K1671-UI-001", "題名", T133],
  ["K1671-UI-002", "［中身を見る］", "中身を見る"],
] as const) {
  test(`${id} 承認待ちの行の${name}：頁を丸ごと読み直さずにそのチケットへ移り、外枠の口は増えない`, async ({
    page,
  }) => {
    await mockApi(page);
    const shell = countShell(page);
    await openQueue(page);
    await mark(page);
    await rowOf(page, T133).getByRole("link", { name: press, exact: true }).click();
    await expectArrived(page, new RegExp(`/tickets/${TICKET}$`));
    expect(await kept(page)).toBe(true);
    await expect.poll(() => shell.n).toBe(1);
  });
}

test("K1671-UI-003 一覧で 1 件承認してから別の行のチケットへ移る：左のメニューの承認待ちの数は減った後の数・外枠の口は書いた後の 1 回だけ増える", async ({
  page,
}) => {
  const m = await mockApi(page);
  const shell = countShell(page);
  await openQueue(page);
  await mark(page);
  const after = QUEUE().filter((x) => x.id !== A_INLINE);
  m.on.queue = () => ({ status: 200, body: { data: after, meta: { limit: 20, counts: { total: 2 } } } });
  await approveVia(page, rowOf(page, "見積を出す").getByRole("button", { name: "承認する", exact: true }));
  await expect(rowOf(page, "見積を出す")).toHaveCount(0);
  await rowOf(page, "11 月分の請求書を送る").getByRole("link", { name: "中身を見る", exact: true }).click();
  await expectArrived(page, new RegExp(`/tickets/${TICKET}$`));
  expect(await kept(page)).toBe(true);
  await menuCount(page, 2);
  await expect.poll(() => shell.n).toBe(2);
});

test("K1671-UI-004 チケットの詳細で承認する：開いたまま左のメニューの承認待ちの数が減る", async ({ page }) => {
  const m = await mockApi(page);
  await openTicketSettled(page);
  await menuCount(page, 3);
  m.on.queue = () => ({
    status: 200,
    body: { data: QUEUE().filter((x) => x.id !== A_OPEN), meta: { limit: 20, counts: { total: 2 } } },
  });
  m.on.ticket = () => ({
    status: 200,
    body: { data: ticketOf({ stage: "running", run: { phase: "execute", status: "running", pc: "live" } }) },
  });
  await approveVia(page, bandOf(page).getByRole("button", { name: "承認して送る" }));
  await menuCount(page, 2);
});

test("K1671-UI-005 書いた後の外枠の読みが落ちても、左のメニューの名前と項目は前のまま（空にしない）", async ({
  page,
}) => {
  const m = await mockApi(page);
  await openTicketSettled(page);
  await menuCount(page, 3);
  let failed = 0;
  await page.route(/\/api\/v1\/shell$/, (r) => {
    failed += 1;
    return r.fulfill({ status: 503, contentType: "application/json", body: '{"error":"error","code":"E-PAGE-003"}' });
  });
  await approveVia(page, bandOf(page).getByRole("button", { name: "承認して送る" }));
  await expect.poll(() => m.approves.length).toBe(1);
  await expect.poll(() => failed).toBe(1);
  await quietFor(page, 300);
  await expect.poll(() => failed).toBe(1);
  await menuCount(page, 3);
});

// ---------------------------------------------------------------- 自分のAI
test("K1671-UI-006 自分のAIの「あなたを待っています」：頁を丸ごと読み直さずに承認待ちへ移り、戻ると「ようす」を新しく読む", async ({
  page,
}) => {
  const room = await mockRoom(page);
  const shell = countShell(page);
  await openRoom(page);
  await mark(page);
  const before = room.reads.now;
  await page.getByRole("link", { name: /^あなたを待っています/ }).click();
  await expectArrived(page, /\/approvals$/);
  expect(await kept(page)).toBe(true);
  await page.goBack();
  await expectArrived(page, /\/ai$/);
  await expect.poll(() => room.reads.now).toBe(before + 1);
  await expect.poll(() => shell.n).toBe(1);
});

test("K1671-UI-007 話す：隠れている間は会話を読まず、流れも開かない。見えたらすぐ 1 回だけ読む", async ({ page }) => {
  await page.clock.install();
  const t = await mockTalk(page);
  await openRoom(page, "/ai/talk");
  await settledOn(page);
  await expect.poll(() => t.streams.length).toBeGreaterThan(0);
  await show(page, "hidden");
  // 隠す前に始まった読みが届き終わってから、数の基準を取る
  await quietFor(page, 300);
  await expect.poll(() => page.evaluate(() => document.visibilityState)).toBe("hidden");
  const reads = t.reads.length;
  const streams = t.streams.length;
  await page.clock.runFor(60_000);
  await quietFor(page, 300);
  await expect.poll(() => [t.reads.length, t.streams.length]).toEqual([reads, streams]);
  await show(page, "visible");
  await expect.poll(() => t.reads.length).toBe(reads + 1);
  await quietFor(page, 300);
  await expect.poll(() => t.reads.length).toBe(reads + 1);
});

test("K1671-UI-011 話す：「ようす」へ移っている間に終わった答えは、「話す」へ戻ると出る（会話と一覧を 1 回ずつ新しく読む）", async ({
  page,
}) => {
  const t = await mockTalk(page);
  await openRoom(page, "/ai/talk");
  await expect.poll(() => t.reads).toEqual([C1]);
  await settledOn(page);
  await mark(page);
  const lists = t.lists;
  const tabs = page.getByRole("navigation", { name: "部屋のタブ" });
  await tabs.getByRole("link", { name: "ようす", exact: true }).click();
  await expectArrived(page, /\/ai$/);
  const late = "離れている間に終わった答えです";
  t.on.view = (id) => ({
    status: 200,
    body: { data: view({ messages: [...LIST_MSGS(), msgOf({ who: "ai", text: late })] }, { id }) },
  });
  await tabs.getByRole("link", { name: "話す", exact: true }).click();
  await expect(page.getByText(late)).toBeVisible();
  expect(await kept(page)).toBe(true);
  await quietFor(page, 300);
  await expect.poll(() => [t.reads, t.lists]).toEqual([[C1, C1], lists + 1]);
});

// ---------------------------------------------------------------- 届いた依頼
const RID = (n: number) => `0193c5a0-0000-7000-8000-0000000f${String(n).padStart(4, "0")}`;
const REQS = [
  { id: RID(1), title: "12 月分の作業報告書もほしい", state: "new" },
  { id: RID(2), title: "管理画面に検索の絞り込みを足したい", state: "asking" },
].map((r) => ({
  ...r,
  from_name: "鈴木 健太 様",
  group_name: "セイコー株式会社（ゲスト）",
  route_name: "EG 営業",
  created_at: "2026-11-23T01:20:00Z",
}));
interface Reqs {
  shell: number;
  one: number;
  accepted: boolean;
  draft: boolean;
}
async function openRequests(page: Page, path: string, width = 1440): Promise<Reqs> {
  const w: Reqs = { shell: 0, one: 0, accepted: false, draft: true };
  const u = await person();
  await loginAs(page, u.token);
  await page.route(/127\.0\.0\.1:38617/, (r) => r.fulfill({ status: 404, body: "" }));
  const send = (route: Route, r: Reply) =>
    route.fulfill({ status: r.status, contentType: "application/json", body: JSON.stringify(r.body) });
  await page.route(/\/api\/(v1|auth-ext|auth)\//, (route, req) => {
    const p = new URL(req.url()).pathname;
    if (p === "/api/v1/shell") {
      w.shell += 1;
      return send(route, shellReply({ groups: [{ ...GROUP_SALES, open_count: w.accepted ? 5 : 4 }] }));
    }
    if (p === "/api/v1/members")
      return send(route, ok([{ id: "m-takamoto", display_name: "高本 聖斗", kind_id: "human" }]));
    if (p === "/api/v1/client_requests") return send(route, ok({ items: REQS, counts: { live: REQS.length } }));
    if (/\/accept$/.test(p)) {
      w.accepted = true;
      return send(route, ok({ ticket_id: TICKET, number: "EG-133" }, 201));
    }
    if (/\/draft$/.test(p)) return send(route, ok({ job_id: "j-1" }, 201));
    const id = /^\/api\/v1\/client_requests\/([^/]+)$/.exec(p)?.[1];
    if (!id) return send(route, ok([]));
    w.one += 1;
    return send(
      route,
      ok({
        request: { ...REQS.find((r) => r.id === id)!, body: "12 月分の作業報告書もいただけますか。" },
        messages: [],
        routes: [{ id: "g-eg", name: "EG 営業" }],
        questions: [],
        can_act: true,
        pc_connected: true,
        route_suggestion: null,
        ticket_draft: w.draft
          ? {
              title: "作業報告書を送る",
              kind: "タスク",
              owner: "高本",
              due: "2026-12-26",
              cost: "範囲内",
              route_name: "EG 営業",
            }
          : null,
        reply_draft: null,
      }),
    );
  });
  await page.setViewportSize({ width, height: 900 });
  expect((await page.goto(path))?.status()).toBe(200);
  return w;
}
const reqList = (page: Page) => page.getByRole("complementary", { name: "届いた依頼", exact: true });
const reqTitle = (page: Page, title: string) =>
  page.locator("article.k-f11q-detail").getByRole("heading", { level: 1, name: title, exact: true });

test("K1671-UI-008 依頼の一覧の行・スマホの戻り：頁を丸ごと読み直さずに移り、外枠の口は増えない。今開いている行を押すと頁ごと読み直す（前のまま）", async ({
  page,
}) => {
  const w = await openRequests(page, `/requests/${REQS[0]!.id}`);
  await expect(reqTitle(page, REQS[0]!.title)).toBeVisible();
  await mark(page);
  await reqList(page)
    .getByRole("link", { name: new RegExp(REQS[1]!.title) })
    .click();
  await expectArrived(page, new RegExp(`/requests/${REQS[1]!.id}$`));
  await expect(reqTitle(page, REQS[1]!.title)).toBeVisible();
  expect(await kept(page)).toBe(true);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.locator("a.k-f11q-back").click();
  await expectArrived(page, /\/requests$/);
  expect(await kept(page)).toBe(true);
  await expect.poll(() => w.shell).toBe(1);
  await page.setViewportSize({ width: 1440, height: 900 });
  await reqList(page)
    .getByRole("link", { name: new RegExp(REQS[0]!.title) })
    .click();
  await expectArrived(page, new RegExp(`/requests/${REQS[0]!.id}$`));
  expect(await kept(page)).toBe(true);
  await reqList(page)
    .getByRole("link", { name: new RegExp(REQS[0]!.title) })
    .click();
  await expect.poll(() => kept(page).catch(() => true)).toBe(false);
});

test("K1671-UI-009 依頼からチケットを作る：左のメニューのグループの件数が 1 増える", async ({ page }) => {
  const w = await openRequests(page, `/requests/${REQS[0]!.id}`);
  await expect(reqTitle(page, REQS[0]!.title)).toBeVisible();
  const group = page.getByRole("navigation", { name: "メニュー", exact: true }).getByRole("link", { name: /営業/ });
  await expect(group).toContainText("4");
  await page
    .locator("#k-main")
    .getByRole("button", { name: "チケットを作る", exact: true })
    .and(page.locator(":not(.k-nav-create):not(.k-tab-create)"))
    .click();
  const d = page.getByRole("dialog", { name: "チケットを作る", exact: true });
  await expect(d.getByRole("combobox", { name: "担当", exact: true })).toContainText("高本 聖斗");
  await d.getByRole("button", { name: "作る", exact: true }).click();
  await expect(page.getByText(/チケットを作りました/)).toBeVisible();
  await expect(group).toContainText("5");
  await expect.poll(() => w.shell).toBe(2);
});

test("K1671-UI-010 依頼の案待ち：隠れている間は読まず、見えたらすぐ 1 回読んで、案が入っていれば出す", async ({
  page,
}) => {
  await page.clock.install({ time: new Date("2026-11-23T09:00:00+09:00") });
  const w = await openRequests(page, `/requests/${REQS[0]!.id}`);
  await expect(reqTitle(page, REQS[0]!.title)).toBeVisible();
  w.draft = false;
  await page.reload();
  await page.getByRole("button", { name: "案を作る", exact: true }).click();
  await expect(page.getByText("案を作っています…", { exact: true })).toBeVisible();
  await show(page, "hidden");
  const reads = w.one;
  await page.clock.runFor(180_000);
  await quietFor(page, 300);
  await expect.poll(() => w.one).toBe(reads);
  await expect(page.getByText("案を作っています…", { exact: true }), "2 分の上限に数えない").toBeVisible();
  w.draft = true;
  await show(page, "visible");
  await expect(page.getByText("作業報告書を送る", { exact: true }).first()).toBeVisible();
  await expect.poll(() => w.one).toBe(reads + 1);
});
