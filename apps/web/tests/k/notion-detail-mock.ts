// Notion の作法の詳細（v1.0.4 の R15・K-1454 が持つ。K-1455・K-1458 が読むだけで使う）の画面の試験の道具。
//   土台は K-571 の detail-body-mock.ts の mockDetail（外枠の口・本文・会社の項目・決定ログ・実行の一覧）。この道具はその後に付けるので先に当たる：
//   GET  /api/v1/tickets/:id           → 詳細の答え（ticket・kind・stage・assignee・can・time は t で替えられる。PATCH の 200 を受けた値を次の読みに返す）
//   PATCH /api/v1/tickets/:id          → updateTicket。送った体を patches に積み、reply（無ければ 200）で答える。hold() で答えを止められる
//   GET  /api/v1/tickets/:id/timeline  → やり取り（空・post_count は t.posts）。timeline/seen は 201
//   GET  /api/v1/ticket_kinds          → 種別の選び肢 3 つ（K-1458）
//   GET  /api/v1/shell                 → 外枠の答え（shellData）。グループ 2 つ（営業 EG・経理 KR）。経理が書けるかは krWritable（既定 true）。
//                                        画面のグループ（SCOPES_KEY）は外枠の口から読む（ticket-shell.tsx の readScopes＝readShell）
//   GET  /api/v1/ticket_milestones      → 節目の選び肢（K-1490 の listTicketMilestones・milestones で替えられる・既定 2 つ）
//   GET  /api/v1/tickets/:id/test-specs → 確認項目の一覧（空・meta.can_edit 真。足す小窓は can_edit が真のときだけ開く）
//   固定の待ちは使わない（答えは hold() で止め、返した関数を呼ぶと答える）。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, type Locator, type Page, type Request, type Route } from "@playwright/test";
import { ME, SCOPE, TID, WS, answer, mockDetail, type DetailAnswer, type DetailMock } from "./detail-body-mock";
import { shellData } from "./shell-answer";

export { ME, SCOPE, TID, WS };
export const SCOPE_KR = "22222222-0000-4000-8000-000000000002";
export const KIND_TASK = "33333333-0000-4000-8000-000000000001";
export const KIND_REQ = "33333333-0000-4000-8000-000000000002";
export const KIND_ASK = "33333333-0000-4000-8000-000000000003";
export const TITLE = "セイコー商事の 11 月分の請求書を送る";
export const NUMBER = "EG-571";

type Json = Record<string, unknown>;
export interface Reply {
  status: number;
  body: unknown;
}
export const ok = (data: unknown, meta: Json = {}): Reply => ({ status: 200, body: { data, meta } });
export const err = (status: number, code: string, details: Json[] = []): Reply => ({
  status,
  body: { error: "error", code, message: code, details },
});

/** 詳細の答えのうち、この道具が持つ欄（試験ごとに替える） */
export interface TicketPart {
  ticket: Json;
  kind: Json | null;
  stage: Json | null;
  assignee: Json | null;
  approval: Json | null;
  can: Json;
  time: Json | null;
  /** 節目（K-1492 の getTicket の milestone：{id, name, due_on} | null） */
  milestone: Json | null;
  handover_kinds: string[];
  /** やり取りの書き込みの数（timeline の meta.post_count） */
  posts: number;
}
export const ticketPart = (o: Partial<TicketPart> = {}): TicketPart => ({
  ticket: {
    id: TID,
    number: NUMBER,
    title: TITLE,
    due_on: "2026-12-01",
    start_on: "2026-11-21",
    priority: "mid",
    scope_id: SCOPE,
    kind_id: KIND_TASK,
    created_at: "2026-11-21T00:00:00Z",
    updated_at: "2026-11-21T00:00:00Z",
  },
  kind: { id: KIND_TASK, name: "タスク", color: "#186F69" },
  stage: { key: "todo", name: "未着手" },
  assignee: { id: ME, display_name: "高本" },
  approval: null,
  can: { delegate: false, complete: false, progress: true, actual: true, due: true },
  time: null,
  milestone: null,
  handover_kinds: [],
  posts: 0,
  ...o,
});

export const MS_11 = "44444444-0000-4000-8000-000000000011";
export const MS_12 = "44444444-0000-4000-8000-000000000012";
/** 日本時間の今日から days 日後（YYYY-MM-DD）。まだ来ていない期限は字の日付で書かない（時計を止めない頁で日が過ぎると字が替わる・K-1397 の DC1） */
const daysFromToday = (days: number): string =>
  new Date(Date.now() + 9 * 3600_000 + days * 86400_000).toISOString().slice(0, 10);
export const MILESTONES = [
  { id: MS_11, name: "11月 締め", due_on: "2026-11-30", description: null, position: 1, ticket_count: null },
  { id: MS_12, name: "12月 締め", due_on: daysFromToday(27), description: null, position: 2, ticket_count: null },
];

export interface NotionMock {
  d: DetailMock;
  t: TicketPart;
  /** 届いた PATCH の体（届いた順） */
  patches: Json[];
  /** PATCH の答え（無ければ 200 と送った欄） */
  reply: ((body: Json) => Reply) | null;
  /** GET /api/v1/tickets/:id が来た数 */
  reads: number;
  /** GET timeline が来た数 */
  timelineReads: number;
  /** GET ticket_kinds が来た数 */
  kindReads: number;
  /** GET ticket_milestones が来た数 */
  milestoneReads: number;
  /** 次の PATCH の答えを止める（返した関数で答える） */
  hold: () => () => void;
}

const KINDS = [
  { id: KIND_TASK, name: "タスク", color: "#186F69", position: 1, is_builtin: true },
  { id: KIND_REQ, name: "依頼", color: "#6B5B99", position: 2, is_builtin: false },
  { id: KIND_ASK, name: "問い合わせ", color: "#B45309", position: 3, is_builtin: false },
];
const groupsOf = (krWritable: boolean) => [
  { id: SCOPE, name: "営業", ticket_prefix: "EG", writable: true, open_count: 0 },
  { id: SCOPE_KR, name: "経理", ticket_prefix: "KR", writable: krWritable, open_count: 0 },
];

/** PATCH の 200 で、送った欄を答えの値に入れる（次の読み直しに効く） */
function applyPatch(t: TicketPart, body: Json): void {
  const tk = { ...t.ticket };
  for (const k of ["title", "due_on", "start_on", "priority", "scope_id", "kind_id"] as const)
    if (k in body) tk[k] = body[k];
  t.ticket = tk;
  if ("kind_id" in body) t.kind = KINDS.find((k) => k.id === body["kind_id"]) ?? t.kind;
  if ("milestone_id" in body) {
    const ms = MILESTONES.find((x) => x.id === body["milestone_id"]);
    t.milestone = ms ? { id: ms.id, name: ms.name, due_on: ms.due_on } : null;
  }
  if ("stage_key" in body) {
    const name: Record<string, string> = { todo: "未着手", doing: "作業中", hold: "保留" };
    const key = String(body["stage_key"]);
    t.stage = { key, name: name[key] ?? key };
  }
}

export async function mockNotion(
  page: Page,
  o: {
    detail?: Partial<DetailAnswer>;
    t?: Partial<TicketPart>;
    krWritable?: boolean;
    milestones?: typeof MILESTONES;
  } = {},
): Promise<NotionMock> {
  const d = await mockDetail(page, o.detail ?? {});
  let gate: Promise<void> | null = null;
  const m: NotionMock = {
    d,
    t: ticketPart(o.t),
    patches: [],
    reply: null,
    reads: 0,
    timelineReads: 0,
    kindReads: 0,
    milestoneReads: 0,
    hold: () => {
      let open = (): void => undefined;
      gate = new Promise<void>((r) => (open = r));
      return () => {
        open();
        gate = null;
      };
    },
  };
  const send = (route: Route, r: Reply) =>
    route.fulfill({ status: r.status, contentType: "application/json", body: JSON.stringify(r.body) });
  await page.route(/\/api\/v1\/shell(\?|$)/, (route) =>
    send(route, ok(shellData({ groups: groupsOf(o.krWritable ?? true) }))),
  );
  await page.route(/\/api\/v1\/ticket_milestones(\?|$)/, (route) => {
    m.milestoneReads += 1;
    return send(route, ok(o.milestones ?? MILESTONES, { limit: 200 }));
  });
  await page.route(new RegExp(`/api/v1/tickets/${TID}/test-specs$`), (route) =>
    send(route, ok([], { count: 0, limit: 50, can_edit: true })),
  );
  await page.route(/\/api\/v1\/ticket_kinds(\?|$)/, (route) => {
    m.kindReads += 1;
    return send(route, ok(KINDS, { limit: 200 }));
  });
  await page.route(new RegExp(`/api/v1/tickets/${TID}/timeline/seen$`), (route) =>
    send(route, { status: 201, body: { data: { ticket_id: TID, seen_at: "2026-11-21T00:00:00Z" } } }),
  );
  await page.route(new RegExp(`/api/v1/tickets/${TID}/timeline(\\?|$)`), (route) => {
    m.timelineReads += 1;
    return send(route, ok([], { post_count: m.t.posts, new_count: 0, mine_count: 0, older_count: 0 }));
  });
  await page.route(new RegExp(`/api/v1/tickets/${TID}$`), async (route: Route, req: Request) => {
    if (req.method() === "PATCH") {
      const body = (req.postDataJSON() ?? {}) as Json;
      m.patches.push(body);
      if (gate) await gate;
      const r = m.reply ? m.reply(body) : ok({ ticket: { id: TID, ...body }, changed: Object.keys(body) });
      if (r.status === 200) applyPatch(m.t, body);
      return send(route, r);
    }
    if (req.method() !== "GET" || d.status !== 200) return route.fallback();
    m.reads += 1;
    return send(
      route,
      ok({ ...answer(), ...d.a, ...m.t, handover_kinds: m.t.handover_kinds, ticket: { ...m.t.ticket } }),
    );
  });
  return m;
}

export const WIDTHS = [375, 768, 1023, 1440] as const;
/** 詳細の頁を開く（h1 の題名が見えるまで） */
export async function openNotion(page: Page, width = 1440, title = TITLE): Promise<void> {
  await page.setViewportSize({ width, height: width < 768 ? 812 : 900 });
  const res = await page.goto(`/tickets/${TID}`);
  expect(res?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
}

/** 題名の下の属性の並び（section.k-props・region「属性」） */
export const props = (scope: Page | Locator): Locator => scope.getByRole("region", { name: "属性", exact: true });
/** scope が窓（Locator）でも頁（Page）を返す。filter の has の的は外の的の中で相対に探されるので、頁から作る（窓から作ると 0 件になる） */
const pageOf = (scope: Page | Locator): Page =>
  "page" in scope && typeof (scope as Locator).page === "function" ? (scope as Locator).page() : (scope as Page);
/** 属性の 1 行（名前で引く。必須の印 `<span class="k-prop-req" aria-hidden="true">*</span>` の有無は問わない・K-1454 の決め） */
export const propRow = (scope: Page | Locator, name: string): Locator =>
  props(scope)
    .locator(".k-prop-row")
    .filter({ has: pageOf(scope).locator(".k-prop-name", { hasText: new RegExp(`^${name}\\*?$`) }) });
/** 属性の行の値の所 */
export const propValue = (scope: Page | Locator, name: string): Locator =>
  propRow(scope, name).locator(".k-prop-value");
/** 属性の行の名前の並び（上から） */
export const propNames = (scope: Page | Locator): Promise<string[]> =>
  props(scope)
    .locator(".k-prop-row .k-prop-name")
    .allTextContents()
    .then((xs) => xs.map((x) => x.replace("*", "").trim()));
/** 右のパネル（やり取りと AI だけ） */
export const panel = (page: Page): Locator => page.getByRole("complementary", { name: "チケットのパネル" });
export const tabs = (page: Page): Locator => panel(page).getByRole("navigation", { name: "パネルのタブ" });
export const titleBox = (page: Page): Locator => page.getByRole("heading", { level: 1 });
export const toastOf = (page: Page): Locator => page.locator(".k-toast");
export const overflowX = (page: Page): Promise<number> =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
/** 要素の上端（縦の並びを比べる） */
export const topOf = async (l: Locator): Promise<number> => {
  const b = await l.boundingBox();
  if (!b) throw new Error("要素が描かれていない");
  return b.y;
};
