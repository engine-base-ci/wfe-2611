// 配るもの › プラン › Claude から使う（/ops/skills/plans/mcp・K-1518）の試験の道具と答えの見本（K-1518 が持ち込む・ブラウザの試験と画面の外の試験の両方が読む）。
//   ops-mock.ts（K-965：運営のログインと外枠）と ops-plans-mock.ts（K-991：プランの口）の後ろに、可否の口 3 本と本人確認の取り直しの口の差し替えを足す（後に足した route が先に効く）。
//   答えの形は 11_tickets/K-1517.md の「口」の表（OpsMcpPlanCaps 7 欄・OpsMcpPlanCapsImpact 6 欄・meta）。
//   字・数は下絵（apps/web/app/(dev)/dev/mock/f12-ops2/plan-mcp-v105-data.ts）と同じになる値。今は 2026-12-06 10:15（日本時間）に止める。固定の待ちは使わない
import type { Page, Request, Route } from "@playwright/test";
import { uid } from "./ops-answers";

export const MCP_NOW = new Date("2026-12-06T01:15:00Z");
export const MCP_PATH = "/ops/skills/plans/mcp";

/** 12 のまとまり（K-1517 の MCP_GROUPS と MCP_GROUP_INFO の字そのまま・並びも同じ） */
export const GROUPS_A = [
  {
    key: "view",
    label: "見る",
    description: "チケットの一覧・1 本・全体・探す・つながり・決定・確認項目・成果物・依頼・人の一覧を読む",
  },
  { key: "create", label: "作る", description: "チケット・下書き・決定・確認項目を作る・依頼を受けてチケットにする" },
  {
    key: "update",
    label: "更新",
    description: "チケットの項目・本文・完了・消す・戻す・つながり・成果物・依頼の振り分けと断り",
  },
  { key: "talk", label: "話す", description: "スレッドに書く・直す・消す・星・依頼への返事" },
  { key: "record", label: "記録", description: "操作の記録・本文の版・項目の変わり・実行の記録を読む" },
  { key: "handover", label: "渡す", description: "渡す・受ける・断る・引き取る・促す・取り下げ・ゲストに見せる" },
  { key: "run", label: "実行", description: "Claude がチケットの仕事をする（始める・進み・結果・止める）" },
  { key: "knowledge", label: "知識", description: "ナレッジの読み書き・公開・共有・上げる頼み" },
  { key: "conversation", label: "会話", description: "自分の AI との会話を読む・題名を直す・消す" },
  { key: "self", label: "自分", description: "知らせ・お知らせ・保存した見方・問い合わせ・自分の設定" },
  {
    key: "settings_read",
    label: "設定の読み",
    description: "グループ・層・ゲスト・種別・段・優先・マイルストーン・追加項目・会社の設定・人の詳細を読む",
  },
  {
    key: "settings_write",
    label: "設定の変更",
    description: "上の設定を作る・直す・消す・並べ替え・人を招く（管理者の束）",
  },
] as const;
export const GROUP_KEYS = GROUPS_A.map((g) => g.key);

type Closed = readonly string[];
const plan = (plan_key: string, name: string, places: number, active_places: number, closed: Closed = []) => ({
  plan_key,
  name,
  places,
  active_places,
  closed: [...closed],
});
/** 下絵の 3 つの列（21 か所 ・ Claude 4 ／ 19 か所 ・ Claude 7 ／ 8 か所 ・ Claude 5） */
export const plansOf = (c: { free?: Closed; team?: Closed; business?: Closed } = {}, active = [4, 7, 5]) => [
  plan("free", "無料", 21, active[0] ?? 0, c.free),
  plan("team", "チーム", 19, active[1] ?? 0, c.team),
  plan("business", "ビジネス", 8, active[2] ?? 0, c.business),
];

export const REASON = "実行は Claude の使う量が大きいため、ビジネスだけに分ける（値段を決めるまでの仮）";
export const ME_NAME = "高本 聖斗";
export const SANO_NAME = "佐野 美穂";

const change = (plan_key: string, plan_name: string, group: string, from: string, to: string) => ({
  plan_key,
  plan_name,
  group,
  from,
  to,
});
/** 下絵の 3 つの変え（無料の渡す・実行、チームの実行を閉じる） */
export const CHANGES_A = [
  change("free", "無料", "handover", "open", "closed"),
  change("free", "無料", "run", "open", "closed"),
  change("team", "チーム", "run", "open", "closed"),
];
/** 下絵 oq-plan-mcp-log の 1 行目（12/06 10:12 高本） */
export const MCP_HISTORY_A = {
  id: uid(0x15181),
  at: "2026-12-06T01:12:00Z",
  actor_name: ME_NAME,
  reason: REASON,
  changes: CHANGES_A,
};

export const capsOf = (o: Record<string, unknown> = {}) => ({
  groups: GROUPS_A,
  plans: plansOf(),
  version: 3,
  can_edit: true,
  updated_at: "2026-12-05T09:00:00Z",
  updated_by_name: ME_NAME,
  history: [],
  ...o,
});
/** 既定（全プランで全部できる） */
export const CAPS_A = capsOf();
/** 保存した後（下絵 oq-plan-mcp-saved・oq-plan-mcp-readonly の 3 つが閉じた形） */
export const CAPS_SAVED = capsOf({
  plans: plansOf({ free: ["handover", "run"], team: ["run"] }),
  version: 4,
  updated_at: MCP_HISTORY_A.at,
  history: [MCP_HISTORY_A],
});
/** ほかの人（佐野）が先に変えた後（チームの知識を閉じた） */
export const CAPS_LATEST = capsOf({
  plans: plansOf({ team: ["knowledge"] }),
  version: 4,
  updated_at: "2026-12-06T01:08:00Z",
  updated_by_name: SANO_NAME,
});

const row = (n: number, name: string, plan_key: string, plan_name: string, groups: string[], uses: number) => ({
  tenant_id: uid(0x15190 + n),
  name,
  plan_key,
  plan_name,
  groups,
  uses,
});
/** 下絵の影響（8 か所・23 人・158 回・無料 3・チーム 5。表は先の 4 行・ほか 4 か所） */
export const IMPACT_A = {
  changes: CHANGES_A,
  places: 8,
  people: 23,
  uses: 158,
  by_plan: { free: 3, team: 5, business: 0 },
  rows: [
    row(1, "ミナト企画", "team", "チーム", ["run"], 61),
    row(2, "ENGINE BASE", "team", "チーム", ["run"], 44),
    row(3, "北村デザイン", "team", "チーム", ["run"], 19),
    row(4, "そら工房", "free", "無料", ["handover", "run"], 12),
    row(5, "ワークスペース 5", "team", "チーム", ["run"], 9),
    row(6, "ワークスペース 6", "free", "無料", ["run"], 6),
    row(7, "ワークスペース 7", "team", "チーム", ["run"], 4),
    row(8, "ワークスペース 8", "free", "無料", ["handover"], 3),
  ],
};
/** 開けるだけ（チームの実行を開ける）の影響：数は 0・行は空 */
export const IMPACT_OPEN = {
  changes: [change("team", "チーム", "run", "closed", "open")],
  places: 0,
  people: 0,
  uses: 0,
  by_plan: { free: 0, team: 0, business: 0 },
  rows: [],
};
export const SAVED_A = { data: CAPS_SAVED, meta: { notified_places: 8, notified_people: 11 } };
export const CONFLICT_A = {
  error: "conflict",
  code: "E-OPS-027",
  detail: { by_name: SANO_NAME, at: "2026-12-06T01:08:00Z" },
};
export const STEP_UP_A = { error: "forbidden", code: "STEP_UP_REQUIRED" };

export type Reply = { status: number; body: unknown } | "abort";
export type McpKey = "caps" | "impact" | "save";
export interface McpMock {
  calls: string[];
  bodies: Partial<Record<McpKey, unknown[]>>;
  /** 答え（Promise を返すと、その間は答えを止める＝読み込み中・保存中） */
  on: Record<McpKey, (req: Request) => Reply | Promise<Reply>>;
}
const ROUTES: readonly [McpKey, string, RegExp][] = [
  ["impact", "POST", /^\/api\/v1\/ops\/mcp_plan_caps\/impact$/],
  ["caps", "GET", /^\/api\/v1\/ops\/mcp_plan_caps$/],
  ["save", "PUT", /^\/api\/v1\/ops\/mcp_plan_caps$/],
];

/** mockOps（ops-mock.ts）と mockPlans（ops-plans-mock.ts）を呼んだ後に呼ぶ。本人確認の取り直しの口もここで差し替える */
export async function mockPlanMcp(page: Page): Promise<McpMock> {
  const m: McpMock = {
    calls: [],
    bodies: {},
    on: {
      caps: () => ({ status: 200, body: { data: CAPS_A } }),
      impact: () => ({ status: 200, body: { data: IMPACT_A } }),
      save: () => ({ status: 200, body: SAVED_A }),
    },
  };
  await page.route(/\/api\/v1\/(me\/security|auth\/step-up)$/, async (route: Route, req: Request) => {
    const p = new URL(req.url()).pathname;
    m.calls.push(`${req.method()} ${p}`);
    const mine = p.endsWith("/me/security");
    await route.fulfill({
      status: mine ? 403 : 201,
      contentType: "application/json",
      body: JSON.stringify(
        mine ? { error: "forbidden", code: "FORBIDDEN" } : { data: { step_up_at: new Date().toISOString() } },
      ),
    });
  });
  await page.route(/\/api\/v1\/ops\/mcp_plan_caps/, async (route: Route, req: Request) => {
    const u = new URL(req.url());
    const hit = ROUTES.find(([, method, rx]) => method === req.method() && rx.test(u.pathname));
    if (!hit) return route.fallback();
    const [key] = hit;
    m.calls.push(`${req.method()} ${u.pathname}${u.search}`);
    if (req.method() !== "GET") (m.bodies[key] ??= []).push(req.postDataJSON() as unknown);
    const r = await m.on[key](req);
    if (r === "abort") return route.abort("failed");
    await route.fulfill({
      status: r.status,
      headers: { "access-control-allow-origin": "*" },
      contentType: "application/json",
      body: JSON.stringify(r.body),
    });
  });
  return m;
}

/** 呼ばれた回数（「METHOD 道の頭」で数える） */
export const countMcp = (m: McpMock, prefix: string): number => m.calls.filter((c) => c.startsWith(prefix)).length;
/** 答えを止める（返さない）。読み込み中・保存中の形を見るため */
export const hold = (): Promise<Reply> => new Promise<Reply>(() => undefined);
