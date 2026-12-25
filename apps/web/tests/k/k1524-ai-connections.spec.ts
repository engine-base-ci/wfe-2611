// K-1524「つないだ AI の一覧と取り消し（自分の設定 › つないだ AI ／ ワークスペースの管理 › つないだ AI）」と「記録の画面の scope self」の画面の試験（実 Chrome）。
//   正のモック：/dev/mock/f10 の ai-me-*・ai-ws-*（下絵 render-v105-ai.tsx・本番の部品・代表 OK answer=8ea5aef1bf4b）。
//   ログイン・外枠・役は本物。口 4 本（listMyAiConnections・revokeMyAiConnection・listAiConnections・revokeAiConnection）だけを網の手前で差し替える。
//   記録の画面は f10-ops-kit.ts の mockOps（listAuditEvents）を使う。固定の時間の待ちは使わない（K-1525）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Page, type Request, type Route } from "@playwright/test";
import { signupViaApi, viewerViaApi } from "../_lib/api";
import { F10_PAIRS, MOCK_BASE, WS_NAME, err, ok, openAt, overflowX, toast, type Reply } from "./f10-kit";
import { entry, mockOps } from "./f10-ops-kit";
import { MATCH_WIDTHS, matchMock } from "./stage2-match";
import { expectArrived } from "../_lib/arrive";
import type { FidelityPair } from "../../../../scripts/ci/fidelity_compare.mjs";

type AiOp = "mine" | "revokeMine" | "all" | "revokeAll";
interface AiCall {
  op: AiOp;
  id: string;
}
const TABLE: readonly [AiOp, string, RegExp][] = [
  ["mine", "GET", /\/api\/v1\/me\/ai-connections$/],
  ["revokeMine", "DELETE", /\/api\/v1\/me\/ai-connections\/[^/]+$/],
  ["all", "GET", /\/api\/v1\/ai-connections$/],
  ["revokeAll", "DELETE", /\/api\/v1\/ai-connections\/[^/]+$/],
];
/** 画面の「いま」（日本時間 2026-12-06 12:00）。下絵の字（12/06・2 時間前・昨日・11/30）と同じ字になるよう時計を止める（タイマーは動く） */
const NOW = new Date("2026-12-06T03:00:00Z");
const WS = { id: "0193c5a0-0000-7000-8000-00000000f001", name: "ENGINE BASE" };
const CLAUDE = { name: "Claude", host: "claude.ai", kind: "cimd" };
const DESKTOP = { name: "Claude Desktop", host: "claude.ai", kind: "cimd" };
const conn = (id: string, created: string, last: string | null, o: Record<string, unknown> = {}) => ({
  id,
  client: CLAUDE,
  workspace: WS,
  created_at: created,
  last_used_at: last,
  working: false,
  ...o,
});
const G1 = "0193c5a0-0000-7000-8000-0000000a1001";
const G2 = "0193c5a0-0000-7000-8000-0000000a1002";
const G3 = "0193c5a0-0000-7000-8000-0000000a1003";
const G4 = "0193c5a0-0000-7000-8000-0000000a1004";
const G5 = "0193c5a0-0000-7000-8000-0000000a1005";
const who = (id: string, name: string, mine = false) => ({ member: { id, name, mine } });
// 下絵 data-v105.ts の MY_GRANTS・ALL_GRANTS と同じ人・名前・日付（つないだ 12/06・11/30・12/02・12/01・11/28 ／ 使った 2 時間前・11/30・昨日・まだ・11/29）
const g1 = (o = {}) => conn(G1, "2026-12-05T15:30:00Z", "2026-12-06T01:00:00Z", { working: true, ...o });
const g2 = (o = {}) => conn(G2, "2026-11-30T01:00:00Z", "2026-11-30T05:00:00Z", { client: DESKTOP, ...o });
const MY = () => [g1(), g2()];
const ALL = () => [
  g1(who("taka", "高本 聖斗", true)),
  g2(who("taka", "高本 聖斗", true)),
  conn(G3, "2026-12-02T01:00:00Z", "2026-12-05T01:00:00Z", who("sato", "佐藤 花子")),
  conn(G4, "2026-12-01T01:00:00Z", null, who("suzuki", "鈴木 一郎")),
  conn(G5, "2026-11-28T01:00:00Z", "2026-11-29T01:00:00Z", { client: DESKTOP, ...who("tanaka", "田中 美咲") }),
];

interface AiApi {
  calls: AiCall[];
  count: (op: AiOp) => number;
  set: (op: AiOp, fn: (c: AiCall) => Reply) => void;
  queue: (op: AiOp, ...r: Reply[]) => void;
  hold: (op: AiOp) => () => void;
  state: { mine: ReturnType<typeof MY>; all: ReturnType<typeof ALL>; capped: boolean };
}
async function mockAi(
  page: Page,
  o: { mine?: ReturnType<typeof MY>; all?: ReturnType<typeof ALL>; capped?: boolean } = {},
) {
  const st = { mine: o.mine ?? MY(), all: o.all ?? ALL(), capped: o.capped ?? false };
  const calls: AiCall[] = [];
  const fns = new Map<AiOp, (c: AiCall) => Reply>();
  const queues = new Map<AiOp, Reply[]>();
  const holds = new Map<AiOp, Promise<void>>();
  const defaults: Record<AiOp, (c: AiCall) => Reply> = {
    mine: () => ok({ connections: st.mine }),
    all: () => ok({ connections: st.all, capped: st.capped }),
    revokeMine: (c) => {
      st.mine = st.mine.filter((x) => x.id !== c.id);
      return ok({ revoked: true });
    },
    revokeAll: (c) => {
      st.all = st.all.filter((x) => x.id !== c.id);
      return ok({ revoked: true });
    },
  };
  const api: AiApi = {
    calls,
    state: st,
    count: (op) => calls.filter((c) => c.op === op).length,
    set: (op, fn) => void fns.set(op, fn),
    queue: (op, ...r) => void queues.set(op, [...(queues.get(op) ?? []), ...r]),
    hold: (op) => {
      let open = () => {};
      holds.set(op, new Promise<void>((r) => (open = r)));
      return () => open();
    },
  };
  await page.clock.setFixedTime(NOW);
  await page.route(/127\.0\.0\.1:38617/, (r) => r.fulfill({ status: 404, body: "" }));
  await page.route(/\/api\/v1\/(me\/)?ai-connections/, async (route: Route, req: Request) => {
    const url = new URL(req.url());
    const hit = TABLE.find(([, m, rx]) => m === req.method() && rx.test(url.pathname));
    if (!hit) return route.fallback();
    const call: AiCall = { op: hit[0], id: url.pathname.split("/").at(-1)! };
    calls.push(call);
    const held = holds.get(call.op);
    if (held) await held;
    const q = queues.get(call.op);
    const r = q?.length ? q.shift()! : (fns.get(call.op) ?? defaults[call.op])(call);
    await route.fulfill({ status: r.status, contentType: "application/json", body: JSON.stringify(r.body) });
  });
  return api;
}

const ME_SEC = 'section[aria-labelledby="ai-title"]';
const WS_SEC = 'section[aria-labelledby="ws-ai-title"]';
const rows = (page: Page, sec: string) =>
  page.locator(`${sec} .k-set-row`).filter({ has: page.getByRole("button", { name: "取り消す" }) });
const dlg = (page: Page) => page.getByRole("alertdialog");
const AI_PAIRS: FidelityPair[] = [
  ...F10_PAIRS.filter((p) =>
    [
      "ws",
      "sub",
      "sub-item",
      "h1",
      "card",
      "row-set",
      "callout",
      "dialog",
      "dialog-title",
      "dialog-btn",
      "toast",
    ].includes(p.name),
  ),
  {
    name: "desc",
    role: "desc",
    canvas: ".k-page-head p",
    app: ".k-page-head p",
    props: ["font-size", "color", "texts"],
  },
  {
    name: "pill",
    role: "pill",
    canvas: ".k-set-pill",
    app: ".k-set-pill",
    props: ["height", "background-color", "color", "texts"],
  },
  {
    name: "url",
    role: "url",
    canvas: ".k-f10ai-url",
    app: ".k-f10ai-url",
    props: ["font-size", "font-family", "texts"],
  },
  { name: "note", role: "note", canvas: ".k-set-note", app: ".k-set-note", props: ["font-size", "color", "texts"] },
  {
    name: "search",
    role: "search",
    canvas: ".k-search-field",
    app: ".k-search-field",
    props: ["x", "width", "height"],
  },
  {
    name: "caution",
    role: "caution",
    canvas: ".k-dialog-caution",
    app: ".k-dialog-caution",
    props: ["background-color", "texts"],
  },
  { name: "state", role: "state", canvas: ".k-state", app: ".k-state", props: ["width", "texts"] },
];

let owner: Awaited<ReturnType<typeof signupViaApi>>;
test.beforeAll(async () => {
  owner = await signupViaApi(WS_NAME);
});

/** モックの状態 → 本番の道・開く前の口の形（before）・開いた後の手順（drive） */
interface MockState {
  path: string;
  o?: Parameters<typeof mockAi>[1];
  before?: (mk: AiApi) => void;
  drive?: (page: Page, mk: AiApi) => Promise<void>;
}
const openRevoke = async (page: Page, sec: string, n: number) => {
  await rows(page, sec).nth(n).getByRole("button", { name: "取り消す" }).click();
  await expect(dlg(page)).toBeVisible();
};
const STATES: Record<string, MockState> = {
  "ai-me-list": { path: "/account/ai" },
  "ai-me-empty": { path: "/account/ai", o: { mine: [] } },
  "ai-me-loading": { path: "/account/ai", before: (mk) => void mk.hold("mine") },
  "ai-me-error": { path: "/account/ai", before: (mk) => mk.set("mine", () => err(503, "E-PAGE-003")) },
  "ai-me-revoke": { path: "/account/ai", drive: (page) => openRevoke(page, ME_SEC, 0) },
  "ai-me-revoked": {
    path: "/account/ai",
    drive: async (page) => {
      await openRevoke(page, ME_SEC, 0);
      await dlg(page).getByRole("button", { name: "取り消す" }).click();
      await expect(toast(page)).toBeVisible();
    },
  },
  "ai-me-revoke-failed": {
    path: "/account/ai",
    before: (mk) => mk.set("revokeMine", () => err(503, "E-PAGE-003")),
    drive: async (page) => {
      await openRevoke(page, ME_SEC, 0);
      await dlg(page).getByRole("button", { name: "取り消す" }).click();
      await expect(page.locator(".k-callout")).toBeVisible();
    },
  },
  "ai-ws-list": { path: "/workspace/ai" },
  "ai-ws-filtered": { path: `/workspace/ai?q=${encodeURIComponent("佐藤")}` },
  "ai-ws-revoke": { path: "/workspace/ai", drive: (page) => openRevoke(page, WS_SEC, 2) },
  "ai-ws-empty": { path: "/workspace/ai", o: { all: [] } },
};
/** 開いた後の目印：読み込み中は棒の status・ほかは本文のカードか状態の箱 */
const ready = async (page: Page, id: string) => {
  if (id === "ai-me-loading") await expect(page.locator(`${ME_SEC} [data-state="loading"]`)).toBeVisible();
  else await expect(page.locator('.k-set-card, .k-state:not([data-state="loading"])').first()).toBeVisible();
};
for (const [id, st] of Object.entries(STATES)) {
  for (const wd of MATCH_WIDTHS) {
    test(`K1524-UI-001 ${id} 幅 ${wd}：第 2 ナビ・見出し・カード・行・札・小窓・知らせの字と形がモックと同じ`, async ({
      browser,
    }) => {
      const { bad, rows: r } = await matchMock(
        browser,
        id,
        wd,
        async (page) => {
          const mk = await mockAi(page, st.o ?? {});
          st.before?.(mk);
          await openAt(page, owner.token, st.path, wd);
          await ready(page, id);
          await st.drive?.(page, mk);
        },
        { pairs: AI_PAIRS, base: MOCK_BASE, blur: true },
      );
      expect(r.length, "比べた役が 1 つも無い").toBeGreaterThan(1);
      expect(bad, bad.join("\n")).toEqual([]);
    });
  }
}
for (const wd of MATCH_WIDTHS) {
  test(`K1524-UI-001 ai-ws-no-access 幅 ${wd}：管理者でない人は「この画面を見る権限がありません」の箱がモックと同じ`, async ({
    browser,
  }) => {
    const viewer = await viewerViaApi();
    const { bad, rows: r } = await matchMock(
      browser,
      "ai-ws-no-access",
      wd,
      async (page) => {
        await mockAi(page);
        await openAt(page, viewer.token, "/workspace/ai", wd);
        await expect(page.locator(".k-state")).toBeVisible();
      },
      { pairs: AI_PAIRS, base: MOCK_BASE, blur: true },
    );
    expect(r.length).toBeGreaterThan(0);
    expect(bad, bad.join("\n")).toEqual([]);
  });
}

test("K1524-UI-002 /account/ai を開くと listMyAiConnections を 1 回。見出し「つないだ AI」・パンくず「自分の設定 › つないだ AI」・第 2 ナビの今の場所・行の字・仕事中の札は 1 行目だけ", async ({
  page,
}) => {
  const mk = await mockAi(page);
  await openAt(page, owner.token, "/account/ai");
  await expect(page.locator(ME_SEC).getByRole("heading", { level: 1, name: "つないだ AI", exact: true })).toBeVisible();
  await expect(rows(page, ME_SEC)).toHaveCount(2);
  await expect.poll(() => mk.count("mine")).toBe(1);
  const sub = page.locator('aside[aria-label="自分の設定の中"]');
  await expect(sub.getByRole("link", { name: "つないだ AI", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(sub.getByRole("link", { name: "つないだ AI", exact: true })).toHaveAttribute("href", "/account/ai");
  await expect(page.getByRole("navigation", { name: "いまの場所" })).toContainText("つないだ AI");
  await expect(rows(page, ME_SEC).nth(0)).toContainText("Claude（claude.ai）");
  await expect(rows(page, ME_SEC).nth(0)).toContainText("ENGINE BASE ・");
  await expect(rows(page, ME_SEC).nth(0)).toContainText("最後に使った 2 時間前");
  await expect(rows(page, ME_SEC).nth(1)).toContainText("Claude Desktop（claude.ai）");
  await expect(rows(page, ME_SEC).nth(0).locator(".k-set-pill")).toHaveText("仕事中");
  await expect(rows(page, ME_SEC).nth(1).locator(".k-set-pill")).toHaveCount(0);
  await expect(page.locator(ME_SEC)).toContainText("Claude がしたことは、あなたの名前で記録に残る");
  // カードの題 2 つと HowCard の下の字（確認 K-1524-C の F5・下絵と本番が同じ部品なので UI-001 では言い当てない）
  await expect(page.locator(`${ME_SEC} h2`)).toHaveText(["つないだ AI", "Claude につなぐには"]);
  await expect(page.locator(ME_SEC)).toContainText(
    "Claude の 設定 › コネクタ › カスタムコネクタを追加 に、この URL を貼る。Kaname のログインと許可の画面が開く",
  );
});

test("K1524-UI-003 まだ無い：「まだ AI をつないでいません」とつなぎ方のカード。URL は Kaname の口の出どころ＋/mcp・［写す］で同じ字が写り「URL を写しました」", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await mockAi(page, { mine: [] });
  await openAt(page, owner.token, "/account/ai");
  await expect(page.getByText("まだ AI をつないでいません", { exact: true })).toBeVisible();
  const url = page.locator(".k-f10ai-url");
  await expect(url).toHaveText(/^https?:\/\/[^\s]+\/mcp$/);
  await page.getByRole("button", { name: "URL を写す" }).click();
  await expect(toast(page)).toContainText("URL を写しました");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(await url.innerText());
  await expect(rows(page, ME_SEC)).toHaveCount(0);
});

test("K1524-UI-004 読み込み中：答えを待つ間は見出しと第 2 ナビが出て、並びの所は棒（status「つないだ AI を読み込んでいます…」）。答えで行 2", async ({
  page,
}) => {
  const mk = await mockAi(page);
  const open = mk.hold("mine");
  await openAt(page, owner.token, "/account/ai");
  await expect(page.locator(ME_SEC).getByRole("status")).toHaveText("つないだ AI を読み込んでいます…");
  await expect(page.locator('aside[aria-label="自分の設定の中"]')).toBeVisible();
  await expect(rows(page, ME_SEC)).toHaveCount(0);
  open();
  await expect(rows(page, ME_SEC)).toHaveCount(2);
  await expect(page.locator(`${ME_SEC} [aria-busy="true"]`)).toHaveCount(0);
});

test("K1524-UI-005 読めなかった（503）：「読み込めませんでした」の箱・［もう一度］で読み直して行 2", async ({
  page,
}) => {
  const mk = await mockAi(page);
  mk.queue("mine", err(503, "E-PAGE-003"));
  await openAt(page, owner.token, "/account/ai");
  await expect(page.locator(`${ME_SEC} .k-state[data-state="error"]`)).toContainText("読み込めませんでした");
  await page.getByRole("button", { name: "もう一度", exact: true }).click();
  await expect(rows(page, ME_SEC)).toHaveCount(2);
  await expect.poll(() => mk.count("mine")).toBe(2);
});

test("K1524-UI-006 本人の取り消し：確かめの題・仕事中の注意。［やめる］は口を呼ばない。［取り消す］で DELETE 1 回 → 読み直して行が消え「Claude（claude.ai）のつなぎを取り消しました」", async ({
  page,
}) => {
  const mk = await mockAi(page);
  await openAt(page, owner.token, "/account/ai");
  await rows(page, ME_SEC).first().getByRole("button", { name: "取り消す" }).click();
  await expect(dlg(page)).toContainText("Claude（claude.ai）のつなぎを取り消します");
  await expect(dlg(page).locator(".k-dialog-caution")).toHaveText("この AI が今している仕事は、途中で止まります");
  await dlg(page).getByRole("button", { name: "やめる" }).click();
  await expect(dlg(page)).toHaveCount(0);
  expect(mk.count("revokeMine")).toBe(0);
  await rows(page, ME_SEC).first().getByRole("button", { name: "取り消す" }).click();
  await dlg(page).getByRole("button", { name: "取り消す" }).click();
  await expect(toast(page)).toContainText("Claude（claude.ai）のつなぎを取り消しました");
  await expect(rows(page, ME_SEC)).toHaveCount(1);
  await expect.poll(() => mk.calls.filter((c) => c.op === "revokeMine").map((c) => c.id)).toEqual([G1]);
  await expect.poll(() => mk.count("mine")).toBe(2);
  await expect(rows(page, ME_SEC).first()).toContainText("Claude Desktop");
});

test("K1524-UI-007 取り消せなかった（503）：小窓が閉じ、赤い箱「取り消せませんでした。つなぎはまだ生きています…」・行は残る。もう一度押すと通って箱が消える", async ({
  page,
}) => {
  const mk = await mockAi(page);
  mk.queue("revokeMine", err(503, "E-PAGE-003"));
  await openAt(page, owner.token, "/account/ai");
  await rows(page, ME_SEC).first().getByRole("button", { name: "取り消す" }).click();
  await dlg(page).getByRole("button", { name: "取り消す" }).click();
  await expect(page.locator('.k-callout[data-tone="danger"]')).toContainText(
    "取り消せませんでした。つなぎはまだ生きています",
  );
  await expect(dlg(page)).toHaveCount(0);
  await expect(rows(page, ME_SEC)).toHaveCount(2);
  await rows(page, ME_SEC).first().getByRole("button", { name: "取り消す" }).click();
  await dlg(page).getByRole("button", { name: "取り消す" }).click();
  await expect(rows(page, ME_SEC)).toHaveCount(1);
  await expect(page.locator(".k-callout")).toHaveCount(0);
});

test("K1524-UI-008 対象の状態：ほかの所でもう取り消されていた（404）→ 読み直して行が消え「このつなぎはもう取り消されていました」・赤い箱は出ない", async ({
  page,
}) => {
  const mk = await mockAi(page);
  mk.set("revokeMine", (c) => {
    mk.state.mine = mk.state.mine.filter((x) => x.id !== c.id);
    return err(404, "NOT_FOUND");
  });
  await openAt(page, owner.token, "/account/ai");
  await rows(page, ME_SEC).first().getByRole("button", { name: "取り消す" }).click();
  await dlg(page).getByRole("button", { name: "取り消す" }).click();
  await expect(toast(page)).toContainText("このつなぎはもう取り消されていました");
  await expect(rows(page, ME_SEC)).toHaveCount(1);
  await expect(page.locator(".k-callout")).toHaveCount(0);
});

test("K1524-UI-009 操作の揺れ：答えを待つ間は［取り消す］が処理中・［やめる］も Esc も効かない。2 回押しても DELETE は 1 回", async ({
  page,
}) => {
  const mk = await mockAi(page);
  const open = mk.hold("revokeMine");
  await openAt(page, owner.token, "/account/ai");
  await rows(page, ME_SEC).first().getByRole("button", { name: "取り消す" }).click();
  const go = dlg(page).getByRole("button", { name: "取り消す" });
  await go.click();
  await go.click({ force: true });
  await expect(go).toHaveAttribute("aria-busy", "true");
  await page.keyboard.press("Escape");
  await expect(dlg(page)).toBeVisible();
  open();
  await expect(dlg(page)).toHaveCount(0);
  await expect.poll(() => mk.count("revokeMine")).toBe(1);
});

test("K1524-UI-010 /workspace/ai（管理者）：listAiConnections を 1 回。会社の帯・第 2 ナビの「つないだ AI」（記録と設定の間・今の場所）・カードの題「会社の全員（5 件）」・行「佐藤 花子 ・ Claude（claude.ai）」・まだ使っていない", async ({
  page,
}) => {
  const mk = await mockAi(page);
  await openAt(page, owner.token, "/workspace/ai");
  await expect(page.locator(WS_SEC).getByRole("heading", { level: 1, name: "つないだ AI", exact: true })).toBeVisible();
  await expect(rows(page, WS_SEC)).toHaveCount(5);
  await expect.poll(() => mk.count("all")).toBe(1);
  expect(mk.count("mine")).toBe(0);
  await expect(page.locator(".k-inv-ws")).toBeVisible();
  const sub = page.locator('aside[aria-label="ワークスペースの管理の中"]');
  await expect(sub.locator(".k-me-sub-t")).toHaveText(["メンバー", "チケットの設定", "記録", "つないだ AI", "設定"]);
  await expect(sub.getByRole("link", { name: "つないだ AI", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(page.locator(WS_SEC)).toContainText("会社の全員（5 件）");
  await expect(rows(page, WS_SEC).nth(2)).toContainText("佐藤 花子 ・ Claude（claude.ai）");
  await expect(rows(page, WS_SEC).nth(3)).toContainText("最後に使った まだ使っていない");
});

test("K1524-UI-011 名前で探す：「佐藤」で 1 件・題「会社の全員（1 件）」・URL は ?q=佐藤 に置き換わり口は呼び直さない。「　佐藤　」も同じ・合わない字は「合う物がありません」・?q 付きで開くと絞った形", async ({
  page,
}) => {
  const mk = await mockAi(page);
  await openAt(page, owner.token, "/workspace/ai");
  await expect(rows(page, WS_SEC)).toHaveCount(5);
  const box = page.getByLabel("メンバーの名前で探す", { exact: true });
  await box.fill("佐藤");
  await expect(rows(page, WS_SEC)).toHaveCount(1);
  await expect(page.locator(WS_SEC)).toContainText("会社の全員（1 件）");
  await expectArrived(page, /\/workspace\/ai\?q=%E4%BD%90%E8%97%A4$/);
  await box.fill("　佐藤　");
  await expect(rows(page, WS_SEC)).toHaveCount(1);
  await box.fill("田村");
  await expect(page.locator(WS_SEC)).toContainText("合う物がありません");
  await expect(rows(page, WS_SEC)).toHaveCount(0);
  await expect.poll(() => mk.count("all")).toBe(1);
  await page.goto(`/workspace/ai?q=${encodeURIComponent("佐藤")}`);
  await expect(rows(page, WS_SEC)).toHaveCount(1);
  await expect(box).toHaveValue("佐藤");
});

test("K1524-UI-012 管理者がほかの人の分を取り消す：題「佐藤 花子 さんの Claude（claude.ai）のつなぎを取り消します」・本人に知らせる字。DELETE /ai-connections/<id> 1 回 → 読み直して 4 件・知らせ", async ({
  page,
}) => {
  const mk = await mockAi(page);
  await openAt(page, owner.token, "/workspace/ai");
  await rows(page, WS_SEC).nth(2).getByRole("button", { name: "取り消す" }).click();
  await expect(dlg(page)).toContainText("佐藤 花子 さんの Claude（claude.ai）のつなぎを取り消します");
  await expect(dlg(page)).toContainText("佐藤 花子 さんにお知らせで伝えます");
  await expect(dlg(page).locator(".k-dialog-caution")).toHaveCount(0);
  await dlg(page).getByRole("button", { name: "取り消す" }).click();
  await expect(toast(page)).toContainText("佐藤 花子 さんの Claude（claude.ai）のつなぎを取り消しました");
  await expect(rows(page, WS_SEC)).toHaveCount(4);
  await expect.poll(() => mk.calls.filter((c) => c.op === "revokeAll").map((c) => c.id)).toEqual([G3]);
  expect(mk.count("revokeMine")).toBe(0);
  await expect.poll(() => mk.count("all")).toBe(2);
  await expect(page.locator(WS_SEC)).toContainText("会社の全員（4 件）");
});

test("K1524-UI-013 管理者が管理の画面で自分の分（mine）を取り消す：題に「さんの」が付かず、本人の字（Claude からつなぎ直す）", async ({
  page,
}) => {
  await mockAi(page);
  await openAt(page, owner.token, "/workspace/ai");
  await rows(page, WS_SEC).nth(1).getByRole("button", { name: "取り消す" }).click();
  await expect(dlg(page)).toContainText("Claude Desktop（claude.ai）のつなぎを取り消します");
  await expect(dlg(page)).not.toContainText("さんの");
  await expect(dlg(page)).toContainText("Claude からつなぎ直します");
});

test("K1524-UI-014 会社でまだ誰もつないでいない：「まだ誰も AI をつないでいません」・探す欄とカードは出ない", async ({
  page,
}) => {
  await mockAi(page, { all: [] });
  await openAt(page, owner.token, "/workspace/ai");
  await expect(page.getByText("まだ誰も AI をつないでいません", { exact: true })).toBeVisible();
  await expect(page.getByLabel("メンバーの名前で探す", { exact: true })).toHaveCount(0);
  await expect(page.locator(`${WS_SEC} .k-set-card`)).toHaveCount(0);
});

test("K1524-UI-015 管理者でない人：閲覧のみ（R4）は口を呼ばずに「この画面を見る権限がありません」。管理者でも口が 403 なら同じ画面", async ({
  page,
}) => {
  const viewer = await viewerViaApi();
  const mk = await mockAi(page);
  await openAt(page, viewer.token, "/workspace/ai");
  await expect(page.getByText("この画面を見る権限がありません", { exact: false })).toBeVisible();
  expect(mk.count("all")).toBe(0);
  const mk2 = await mockAi(page);
  mk2.set("all", () => err(403, "FORBIDDEN"));
  await openAt(page, owner.token, "/workspace/ai");
  await expect(page.getByText("この画面を見る権限がありません", { exact: false })).toBeVisible();
  await expect(page.locator(WS_SEC)).toHaveCount(0);
});

test("K1524-UI-016 500 件で切った答え（capped）：カードの上に「多いので、最後に使った新しい順に 500 件まで出しています」", async ({
  page,
}) => {
  await mockAi(page, { capped: true });
  await openAt(page, owner.token, "/workspace/ai");
  await expect(page.locator(WS_SEC)).toContainText("多いので、最後に使った新しい順に 500 件まで出しています");
  await mockAi(page, { capped: false });
  await page.reload();
  await expect(rows(page, WS_SEC)).toHaveCount(5);
  await expect(page.locator(WS_SEC)).not.toContainText("500 件まで");
});

test("K1524-UI-017 入口：自分の設定の第 2 ナビは「プロフィール・ログインと安全・つないだ AI・PC と使った量・…」で、押すと /account/ai へ（頁を読み直さない）。記録の画面の第 2 ナビから /workspace/ai へ", async ({
  page,
}) => {
  await mockAi(page);
  await mockOps(page);
  await openAt(page, owner.token, "/account");
  const me = page.locator('aside[aria-label="自分の設定の中"]');
  await expect(me.locator(".k-me-sub-t")).toHaveText([
    "プロフィール",
    "ログインと安全",
    "つないだ AI",
    "PC と使った量",
    "預けたログイン情報",
    "お知らせ",
  ]);
  await page.evaluate(() => ((window as unknown as { __k1524: number }).__k1524 = 1));
  await me.getByRole("link", { name: "つないだ AI", exact: true }).click();
  await expectArrived(page, /\/account\/ai$/);
  expect(await page.evaluate(() => (window as unknown as { __k1524?: number }).__k1524)).toBe(1);
  await page.goto("/audit");
  await page
    .locator('aside[aria-label="ワークスペースの管理の中"]')
    .getByRole("link", { name: "つないだ AI", exact: true })
    .click();
  await expectArrived(page, /\/workspace\/ai$/);
  await expect(rows(page, WS_SEC)).toHaveCount(5);
});

for (const path of ["/account/ai", "/workspace/ai"]) {
  test(`K1524-UI-018 ${path} 幅 375・768・1024・1440：横にはみ出さない。375 は第 2 ナビがボタン「… › つないだ AI ▾」`, async ({
    page,
  }) => {
    await mockAi(page);
    for (const wd of [375, 768, 1024, 1440]) {
      await openAt(page, owner.token, path, wd);
      await expect(page.locator("h1", { hasText: "つないだ AI" })).toBeVisible();
      await expect(page.locator(".k-set-row").first()).toBeVisible();
      expect(await overflowX(page), `幅 ${wd}`).toBeLessThanOrEqual(0);
      if (wd === 375) await expect(page.getByRole("button", { name: /› つないだ AI（/ })).toBeVisible();
    }
  });
}

test("K1524-UI-019 キーボード：頁の始めから Tab を押して行の［取り消す］に届き Enter で小窓・焦点は［やめる］・Esc で閉じて焦点は押した［取り消す］に戻る", async ({
  page,
}) => {
  await mockAi(page);
  await openAt(page, owner.token, "/account/ai");
  const btn = rows(page, ME_SEC).first().getByRole("button", { name: "取り消す" });
  await expect(btn).toBeVisible();
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  let reached = false;
  for (let i = 0; i < 120 && !reached; i++) {
    await page.keyboard.press("Tab");
    reached = await btn.evaluate((el) => el === document.activeElement);
  }
  expect(reached, "Tab を 120 回押しても［取り消す］に届かない").toBe(true);
  await page.keyboard.press("Enter");
  await expect(dlg(page).getByRole("button", { name: "やめる" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dlg(page)).toHaveCount(0);
  await expect(btn).toBeFocused();
});

test("K1524-UI-020 記録の画面・閲覧のみ（R4）：口を 1 回呼び、scope self は本文だけ（見出しの下「自分の操作と、見られるチケットの記録」・札なし・会社の帯と第 2 ナビなし・パンくず「記録」）・下の字は管理者だけが全体", async ({
  page,
}) => {
  const viewer = await viewerViaApi();
  const mk = await mockOps(page, {
    scope: "self",
    entries: [entry({ id: "s1", text: "チケット EG-87 の本文を直した" })],
  });
  await openAt(page, viewer.token, "/audit");
  const sec = page.locator('section[aria-labelledby="log-title"]');
  await expect(sec).toContainText("自分の操作と、見られるチケットの記録");
  await expect.poll(() => mk.count("audit")).toBe(1);
  await expect(page.getByRole("group", { name: "札で絞る", exact: true })).toHaveCount(0);
  await expect(page.locator(".k-me-sub")).toHaveCount(0);
  await expect(page.locator(".k-inv-ws")).toHaveCount(0);
  await expect(sec.locator(".k-f10w-entry")).toHaveCount(1);
  await expect(sec).toContainText("ワークスペース全体の記録は、管理者だけが見られる");
  await expect(sec).not.toContainText("自分のグループのチケットと");
});

test("K1524-UI-021 記録の画面：Claude からの行（via claude）は「高本 聖斗（Claude から） が …」・ほかの行は名前のまま", async ({
  page,
}) => {
  await mockOps(page, {
    entries: [
      entry({ id: "c1", text: "チケット EG-90 を作った", via: "claude" }),
      entry({ id: "c2", text: "チケット EG-91 を作った" }),
    ],
  });
  await openAt(page, owner.token, "/audit");
  const line = page.locator(".k-f10w-line");
  await expect(line.filter({ hasText: "EG-90" })).toHaveText("高本 聖斗（Claude から） が チケット EG-90 を作った");
  await expect(line.filter({ hasText: "EG-91" })).toHaveText("高本 聖斗 が チケット EG-91 を作った");
});

test("K1524-UI-022 記録の画面・閲覧のみの口が 403（依頼する側など）→「この画面を見る権限がありません」・本文は出ない", async ({
  page,
}) => {
  const viewer = await viewerViaApi();
  const mk = await mockOps(page);
  mk.set("audit", () => err(403, "FORBIDDEN"));
  await openAt(page, viewer.token, "/audit");
  await expect(page.getByText("この画面を見る権限がありません", { exact: false })).toBeVisible();
  await expect(page.locator('section[aria-labelledby="log-title"]')).toHaveCount(0);
  await expect.poll(() => mk.count("audit")).toBe(1);
});

test("K1524-UI-023 /workspace/ai の読み込み中：会社の帯と第 2 ナビが出て、並びの所は棒（status「つないだ AI を読み込んでいます…」）。答えで行 5（本人の画面と同じ部品・P34）", async ({
  page,
}) => {
  const mk = await mockAi(page);
  const open = mk.hold("all");
  await openAt(page, owner.token, "/workspace/ai");
  await expect(page.locator(WS_SEC).getByRole("status")).toHaveText("つないだ AI を読み込んでいます…");
  await expect(page.locator(".k-inv-ws")).toBeVisible();
  await expect(page.locator('aside[aria-label="ワークスペースの管理の中"]')).toBeVisible();
  await expect(rows(page, WS_SEC)).toHaveCount(0);
  open();
  await expect(rows(page, WS_SEC)).toHaveCount(5);
  await expect(page.locator(`${WS_SEC} [aria-busy="true"]`)).toHaveCount(0);
});

test("K1524-UI-024 /workspace/ai の一覧の口が 503：「読み込めませんでした」の箱・［もう一度］で読み直して行 5（本人の画面と同じ部品・P34）", async ({
  page,
}) => {
  const mk = await mockAi(page);
  mk.queue("all", err(503, "E-PAGE-003"));
  await openAt(page, owner.token, "/workspace/ai");
  await expect(page.locator(`${WS_SEC} .k-state[data-state="error"]`)).toContainText("読み込めませんでした");
  await expect(rows(page, WS_SEC)).toHaveCount(0);
  await page.getByRole("button", { name: "もう一度", exact: true }).click();
  await expect(rows(page, WS_SEC)).toHaveCount(5);
  await expect.poll(() => mk.count("all")).toBe(2);
});

test("K1524-UI-025 管理の画面で取り消しの口が 503：小窓が閉じ赤い箱・行は 5 のまま。次に 404 なら「このつなぎはもう取り消されていました」・読み直して行 4・赤い箱は消える", async ({
  page,
}) => {
  const mk = await mockAi(page);
  mk.queue("revokeAll", err(503, "E-PAGE-003"));
  await openAt(page, owner.token, "/workspace/ai");
  await openRevoke(page, WS_SEC, 2);
  await dlg(page).getByRole("button", { name: "取り消す" }).click();
  await expect(page.locator('.k-callout[data-tone="danger"]')).toContainText(
    "取り消せませんでした。つなぎはまだ生きています",
  );
  await expect(dlg(page)).toHaveCount(0);
  await expect(rows(page, WS_SEC)).toHaveCount(5);
  mk.set("revokeAll", (c) => {
    mk.state.all = mk.state.all.filter((x) => x.id !== c.id);
    return err(404, "NOT_FOUND");
  });
  await openRevoke(page, WS_SEC, 2);
  await dlg(page).getByRole("button", { name: "取り消す" }).click();
  await expect(toast(page)).toContainText("このつなぎはもう取り消されていました");
  await expect(rows(page, WS_SEC)).toHaveCount(4);
  await expect(page.locator(".k-callout")).toHaveCount(0);
  await expect.poll(() => mk.calls.filter((c) => c.op === "revokeAll").map((c) => c.id)).toEqual([G3, G3]);
});

test("K1524-UI-026 ［写す］が断られた（clipboard が使えない）：一覧の下にもつなぎ方のカードがあり、知らせ「写せませんでした」・「URL を写しました」は出ない", async ({
  page,
}) => {
  await mockAi(page);
  await openAt(page, owner.token, "/account/ai");
  await expect(rows(page, ME_SEC)).toHaveCount(2);
  await expect(page.locator(`${ME_SEC} .k-f10ai-url`)).toHaveText(/^https?:\/\/[^\s]+\/mcp$/);
  await page.evaluate(() => {
    Object.defineProperty(navigator.clipboard, "writeText", {
      configurable: true,
      value: () => Promise.reject(new DOMException("denied", "NotAllowedError")),
    });
  });
  await page.getByRole("button", { name: "URL を写す" }).click();
  await expect(toast(page)).toContainText("写せませんでした");
  await expect(page.locator(".k-toast", { hasText: "URL を写しました" })).toHaveCount(0);
});

// K-1601 つなぐ時の全部許可：全部許可のつなぎ（口の答えの confirm_mode が all）の行にだけ札「全部許可」（見るだけ・切り替えのボタンは作らない）。行 ID は 11_tickets/K-1601.md
for (const [name, path, sec] of [
  ["自分の設定", "/account/ai", ME_SEC],
  ["ワークスペースの管理", "/workspace/ai", WS_SEC],
] as const) {
  test(`K1601-UI-004 ${name} › つないだ AI：confirm_mode all の行にだけ札「全部許可」（仕事中の札の隣）・ask の行には無い・行のボタンは「取り消す」だけ`, async ({
    page,
  }) => {
    await mockAi(page, {
      mine: [g1({ confirm_mode: "all" }), g2({ confirm_mode: "ask" })],
      all: [
        g1({ confirm_mode: "all", ...who("taka", "高本 聖斗", true) }),
        g2({ confirm_mode: "ask", ...who("taka", "高本 聖斗", true) }),
      ],
    });
    await openAt(page, owner.token, path);
    const list = rows(page, sec);
    await expect(list).toHaveCount(2);
    await expect(list.nth(0).locator(".k-set-pill")).toHaveText(["仕事中", "全部許可"]);
    await expect(list.nth(1).locator(".k-set-pill")).toHaveCount(0);
    for (const i of [0, 1]) await expect(list.nth(i).getByRole("button")).toHaveText(["取り消す"]);
  });
}
