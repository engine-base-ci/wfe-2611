// K-1576「読み込み中の表示を、全部の頁で 1 つの部品と 1 つの置き方にそろえる」の画面の試験（実 Chrome）。
//   全部の道（社内の外枠の頁 31・運営の頁 19）を、口の答えを止めたまま開き、読み込み中の棒が置かれた位置を実際の画面で測る。
//   止め方は 2 通り：data（外枠と役の口は通し、頁のデータの口だけ止める＝タブを移ったとき）・all（GET を全部止める＝開き直したとき）。
//   幅は 1440 と 375。見ること（どの道でも同じ決まり）：
//     ・共通の部品（.k-page-loading-body）が 1 つ以上出ている。まっさらでない。積み石（入口の箱の形）を外枠の中で使わない。部品を通さない棒の箱が無い
//     ・置かれた所の幅いっぱい（包みと親の内側の幅の差が 1px 以内）
//     ・上との間が ABOVE の中・左右の間が SIDE 以上（上の帯・見出し・枠線・画面の端にくっつかない）
//     ・枠が二重でない（K-1630：棒の箱が枠線を持つ形を、枠線のある箱の中に置かない。/ai/done の箱の中の箱を止める）
//   道を足したら ROUTES に足す（足し忘れは K1576-UI-900 が app の page.tsx と突き合わせて赤にする）。
//   ログインと外枠は本物（社内）・前からの差し替え ops-mock（運営）。固定の待ちは使わない。行 ID は 11_tickets/K-1576.md の表と 1 対 1。
import { appendFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import { API, loginAs, setupDone, signupViaApi } from "../_lib/api";
import { LOADING_BODY, measureFrames, measureLoading, type LoadingFrames, type LoadingMeasure } from "./loading-kit";
import { local, mockOps, shellOf, signInOps, uid } from "./ops-mock";

const ID = "0193c5a0-0000-7000-8000-00000000aaaa";
/** 上との間（px）：頁の枠の決まった間（一覧 12・自分の設定の頁 14・ほかの頁 16）から、余白を自分で持つ形（24）まで */
const ABOVE = { min: 12, max: 24 } as const;
/** 左右の間の下限（px）：幅 768 以上は 16・それより狭い幅は 12 */
const sideMin = (width: number) => (width >= 768 ? 16 : 12);
const WIDTHS = [1440, 375] as const;
const MODES = ["data", "all"] as const;
type Mode = (typeof MODES)[number];

/** 社内の外枠の頁（ID の所は在っても無くてもよい：答えを止めるので読み込み中のまま） */
const WORK: readonly string[] = [
  "/tickets",
  "/tickets?view=all",
  `/tickets/${ID}/versions`,
  "/approvals",
  "/ai",
  "/ai/done",
  "/knowledge",
  `/knowledge/${ID}`,
  "/members",
  "/members?tab=guests",
  `/members/${ID}`,
  "/audit",
  "/billing",
  "/inquiry",
  `/inquiry/${ID}`,
  "/notices",
  `/notices/${ID}`,
  "/notifications",
  "/requests",
  `/requests/${ID}`,
  "/settings/company",
  "/settings/template-updates",
  "/settings/credentials",
  "/workspace/ai",
  "/workspace/ticket-settings",
  "/account",
  "/account/ai",
  "/mfa-setup",
  "/setup/bridge",
];
/** 読み込み中を棒にしない頁と、その訳（ここに無い頁は全部、上の決まりで測る） */
const EXEMPT: Readonly<Record<string, string>> = {
  "/tickets/:id": "詳細は本文の形をした専用の棒（NotionDetailSkeleton・K-1482 が形を見る）",
  "/ai/talk": "会話の画面：左の並びと打つ欄を先に出す（棒の箱を持たない）",
  "/ai/chat": "はじめの設定の会話の画面（段の門が先に行き先を決める）",
};
const OPS: readonly string[] = [
  "/ops",
  "/ops/billing",
  "/ops/billing/template",
  "/ops/notices",
  "/ops/notices/new",
  `/ops/notices/${ID}`,
  `/ops/notices/${ID}/edit`,
  "/ops/skills",
  "/ops/skills/operations",
  "/ops/skills/plans",
  "/ops/skills/plans/history",
  "/ops/skills/plans/mcp",
  "/ops/skills/plans/new",
  `/ops/skills/plans/proposals/${ID}`,
  "/ops/skills/templates",
  `/ops/skills/templates/${ID}/new`,
  "/ops/support",
  "/ops/team",
  `/ops/tenants/${ID}`,
];
/** 運営の頁のうち、答えを待たずに描ける頁（読み込み中が無い）と、その訳 */
const OPS_STATIC: Readonly<Record<string, string>> = {
  "/ops/notices/new": "新しく書く欄だけの頁（読む口が無い）",
};
/** 運営のできることの全部（ops-team-mock.ts の CAPS と同じ 9 つ） */
const OPS_CAPS = [
  "inquiry",
  "peek",
  "money",
  "stop",
  "notice",
  "distribute",
  "plan_propose",
  "plan_decide",
  "ops_people",
] as const;

const REPORT = process.env["K1576_REPORT"];
const record = (row: Record<string, unknown>) => {
  if (REPORT) appendFileSync(REPORT, `${JSON.stringify(row)}\n`);
};

/** 測った値が決まりの中かを見る（REPORT があるときは書き出すだけ） */
function check(where: string, width: number, { m, frames }: Settled): void {
  record({ where, width, ...m, frames });
  if (REPORT) return;
  expect(m.main, `${where}：外枠の本文（#k-main）が無い（いまの道 ${m.url}）`).toBe(true);
  expect(m.blank, `${where}：本文がまっさら`).toBe(false);
  expect(m.brand, `${where}：外枠の中で積み石を使っている`).toBe(0);
  expect(m.strayBoxes, `${where}：共通の部品（LoadingBody）を通さない棒の箱がある`).toBe(0);
  expect(m.bodies.length, `${where}：読み込み中の部品（.k-page-loading-body）が出ていない`).toBeGreaterThanOrEqual(1);
  for (const [i, b] of m.bodies.entries()) {
    const at = `${where} の ${i + 1} つ目（${b.shape}・親 ${b.parent}）`;
    expect(Math.abs(b.slack), `${at}：置かれた所の幅いっぱいでない（差 ${b.slack}px）`).toBeLessThanOrEqual(1);
    expect(b.above, `${at}：上との間 ${b.above}px が狭い（上にくっつく）`).toBeGreaterThanOrEqual(ABOVE.min);
    expect(b.above, `${at}：上との間 ${b.above}px が広い`).toBeLessThanOrEqual(ABOVE.max);
    expect(b.left, `${at}：左との間 ${b.left}px が狭い`).toBeGreaterThanOrEqual(sideMin(width));
    expect(b.right, `${at}：右との間 ${b.right}px が狭い`).toBeGreaterThanOrEqual(sideMin(width));
  }
  expect(frames.length, `${where}：枠を読んだ部品の数`).toBe(m.bodies.length);
  for (const [i, f] of frames.entries())
    expect(
      f.framed && f.holders.length > 0,
      `${where} の ${i + 1} つ目：枠が二重（棒の箱が枠線を持ち、置く側 ${f.holders.join("・")} も枠線を持つ）`,
    ).toBe(false);
}

/** 測った値（置かれ方と、枠の重なり） */
interface Settled {
  m: LoadingMeasure;
  frames: LoadingFrames[];
}

/** 読み込み中の部品が出て、位置が動かなくなるまで待ってから測る */
async function settle(page: Page): Promise<Settled> {
  // REPORT（手元で値を書き出すとき）は、部品が出ない頁も測って書き出す
  const shown = expect(page.locator(LOADING_BODY).first()).toBeVisible(REPORT ? { timeout: 4000 } : undefined);
  await (REPORT ? shown.catch(() => undefined) : shown);
  await page.evaluate(() => document.fonts.ready);
  let last = "";
  let m = await measureLoading(page);
  await expect
    .poll(async () => {
      const prev = last;
      m = await measureLoading(page);
      last = JSON.stringify(m);
      return prev === last;
    })
    .toBe(true);
  return { m, frames: await measureFrames(page) };
}

/** 頁のデータの口を止める（答えない）。data：外枠・役・ログインの口は通す。all：GET を全部止める */
async function holdWork(page: Page, mode: Mode): Promise<void> {
  await page.route(/127\.0\.0\.1:38617/, (route) => route.fulfill({ status: 404, body: "" }));
  await page.route(`${API}/**`, async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    const frame = /^\/api\/auth-ext\/(me|setup-state)$|^\/api\/v1\/shell$|^\/api\/auth\//.test(path);
    if (req.method() !== "GET" || (mode === "data" && frame)) return route.continue();
    // 答えない（読み込み中のまま）
  });
}

test.describe("K-1576 社内の外枠の頁の読み込み中の置かれ方", () => {
  // 試験ごとに別の人で入る：止めたままの要求は、ブラウザを閉じる途中に素の名乗り（User-Agent）で口へ届くことがあり、
  //   口のセッションの見張りが「端末が変わった」と見てその人のセッションを閉じる。同じ人を次の試験で使うと 401 でログインへ戻される
  let token = "";
  test.beforeEach(async () => {
    const u = await signupViaApi();
    await setupDone(u);
    token = u.token;
  });

  for (const route of WORK)
    for (const mode of MODES)
      test(`K1576-UI-1 ${route.replace(ID, ":id")}（${mode}）：幅 1440・375 で、共通の部品が置かれた所の幅いっぱい・上と左右にくっつかない`, async ({
        page,
      }) => {
        await loginAs(page, token);
        await holdWork(page, mode);
        for (const width of WIDTHS) {
          await page.setViewportSize({ width, height: width < 768 ? 812 : 900 });
          await page.goto(route);
          check(`${route.replace(ID, ":id")} ${mode} 幅 ${width}`, width, await settle(page));
        }
      });
});

test.describe("K-1576 運営の頁の読み込み中の置かれ方", () => {
  for (const route of OPS.filter((r) => !(r in OPS_STATIC)))
    test(`K1576-UI-2 ${route.replace(ID, ":id")}：幅 1440・375 で、共通の部品が置かれた所の幅いっぱい・上と左右にくっつかない`, async ({
      page,
      baseURL,
    }) => {
      const ops = await mockOps(page);
      // できることを全部持つ運営の人（できることが無いと「見る権限がありません」になり、読み込み中にならない）
      ops.on.shell = () => ({
        status: 200,
        body: { data: shellOf({ operator: { member_id: uid(1), caps: [...OPS_CAPS] } }) },
      });
      // 外枠とログインの口は差し替えのまま通し、頁のデータの口（GET）だけ止める
      await page.route(/\/api\/v1\/ops\//, async (r) => {
        const path = new URL(r.request().url()).pathname;
        if (r.request().method() !== "GET" || path === "/api/v1/ops/shell") return r.fallback();
      });
      await signInOps(page, local(baseURL), "/ops/team");
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: width < 768 ? 812 : 900 });
        await page.goto(`${local(baseURL)}${route}`);
        check(`${route.replace(ID, ":id")} 幅 ${width}`, width, await settle(page));
      }
    });
});

test("K1576-UI-900 app の頁（(work)・(app)・(ops) の page.tsx）は、測る道の表（WORK・OPS）か測らない訳の表（EXEMPT・OPS_STATIC）のどれかに全部載っている", () => {
  const APP = join(dirname(fileURLToPath(import.meta.url)), "../../app");
  const pages = (dir: string): string[] =>
    readdirSync(dir).flatMap((n) => {
      const p = join(dir, n);
      return statSync(p).isDirectory() ? pages(p) : n === "page.tsx" ? [p] : [];
    });
  const routeOf = (file: string) =>
    "/" +
    file
      .slice(APP.length + 1)
      .split("/")
      .slice(0, -1)
      .filter((s) => !/^\(.*\)$/.test(s))
      .map((s) => (/^\[.*\]$/.test(s) ? ":id" : s))
      .join("/");
  const built = ["(work)", "(app)", "(ops)"]
    .flatMap((g) => pages(join(APP, g)))
    .map(routeOf)
    .filter((r) => r !== "/ops/login" && r !== "/ops/setup" && r !== "/ops/:id"); // 運営の入口の箱（外枠なし）と、無い道の受け皿
  const known = new Set(
    [...WORK, ...OPS]
      .map((r) => r.replace(/\?.*$/, "").replaceAll(ID, ":id"))
      .concat(Object.keys(EXEMPT), Object.keys(OPS_STATIC)),
  );
  expect(built.length, "読んだ頁の数").toBeGreaterThan(40);
  expect(built.filter((r) => !known.has(r)).sort(), "測る道の表に無い頁").toEqual([]);
});
