// v1.0.7 K-1601「つなぐ時の全部許可」の画面の試験（実 Chrome）：許可の画面（/oauth/consent）の確かめのしかた（丸 2 つ）。
//   正の絵：決める人が見て決めた下絵の A 案（2026-12-24・丸 2 つ「毎回確かめる（今まで）」／「全部許可」・既定は毎回確かめる）。
//     置き場は「できること」の下・NoteBox の上。全部許可を選んだ時だけ warn の知らせ。下絵 /dev/mock/f1/ai-consent* との突き合わせは K1515-UI-001 が持つ。
//   口（getOAuthConsent・decideOAuthConsent・getMe）は網の手前（page.route）で差し替える（形は k1515-oauth-consent.spec.ts と同じ）。
//   口の振る舞いと DB は apps/api/test/features/F1/oauth-consent.test.ts（K1601-DB-001・002・API-001）が本物の DB で持つ。
//   固定の待ちは使わない。行 ID は 11_tickets/K-1601.md の表に 1 対 1（K1601-UI-004 は k1524-ai-connections.spec.ts）。
import { expect, test, type Locator, type Page, type Request, type Route } from "@playwright/test";
// 作り物の秘密の値は apps/web/test/_fake/secrets.ts に置いた物を使う（.gitleaks.toml が置き場だけを外す・K-328）
import { K363_WEB_TOKEN } from "../../test/_fake/secrets";

test.use({ timezoneId: "Asia/Tokyo" });

const REQ = "16010000-0000-4000-8000-000000001601";
const EB = "e0000000-0000-4000-8000-00000000e601";
const PATH = "/api/v1/auth/oauth/consent";
const CODE = `kmc_${"A".repeat(43)}`;
const ISS = encodeURIComponent("https://api.kaname.test");
const ALLOW_TO = `https://claude.ai/api/mcp/auth_callback?code=${CODE}&state=st-1601&iss=${ISS}`;
const DENY_TO = `https://claude.ai/api/mcp/auth_callback?error=access_denied&state=st-1601&iss=${ISS}`;

const LEGEND = "Claude が変える前に";
const ASK_LABEL = "毎回確かめる（今まで）";
const ASK_DETAIL = "作る・直す・消す・人を招くは、確かめのカードであなたが押してから進みます";
const ALL_LABEL = "全部許可";
const ALL_DETAIL = "確かめのカードを出さずに、そのまま進めます";
const WARN =
  "消すことと人を招くこと（相手にメールが届く）も、あなたに確かめずに進めます。このつなぎだけに効き、自分の設定 › つないだ AI で取り消せます";

const CONSENT = {
  request_id: REQ,
  client: {
    id: "https://claude.ai/oauth/claude.json",
    name: "Claude",
    uri: null,
    kind: "cimd",
    redirect_host: "claude.ai",
  },
  scope: "kaname",
  expires_at: "2026-12-24T10:10:00Z",
  workspaces: [
    {
      id: EB,
      name: "ENGINE BASE",
      current: true,
      role: "admin",
      plan_name: "チームプラン",
      closed_groups: [],
      connected: false,
    },
  ],
};
const ME = {
  member: {
    id: "taka",
    name: "高本 聖斗",
    call_name: null,
    email: "takamoto@engine-base.example",
    avatar: { kind: "text", initial: "高", url: null },
    language: "ja",
    theme: "system",
    week_start: 0,
    timezone: "Asia/Tokyo",
    email_pending: null,
  },
  workspaces: [],
  workspace_name: "ENGINE BASE",
};

interface Mock {
  /** 送った体（許す・断る） */
  decides: Record<string, unknown>[];
  /** 移った戻り先 */
  claude: string[];
}
async function mockApi(page: Page): Promise<Mock> {
  const m: Mock = { decides: [], claude: [] };
  await page.addInitScript((t) => {
    if (window.location.pathname !== "/login") window.localStorage.setItem("kaname.token", t);
  }, K363_WEB_TOKEN);
  await page.route(/127\.0\.0\.1:38617/, (route) => route.fulfill({ status: 404, body: "" }));
  await page.route(/^https:\/\/claude\.ai\//, async (route: Route) => {
    m.claude.push(route.request().url());
    await route.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><p>claude</p>" });
  });
  await page.route(/\/api\/(v1|auth-ext|auth)\//, async (route: Route, req: Request) => {
    const p = new URL(req.url()).pathname;
    const method = req.method();
    let status = 404;
    let body: unknown = { error: "not_found", code: "NOT_FOUND" };
    if (method === "GET" && p === PATH) [status, body] = [200, { data: CONSENT, meta: {} }];
    else if (method === "GET" && p === "/api/v1/me") [status, body] = [200, { data: ME, meta: {} }];
    else if (method === "POST" && p === PATH) {
      const sent = (req.postDataJSON() as Record<string, unknown> | null) ?? {};
      m.decides.push(sent);
      [status, body] = [200, { data: { redirect_to: sent["decision"] === "allow" ? ALLOW_TO : DENY_TO }, meta: {} }];
    }
    await route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  });
  return m;
}

const box = (page: Page) => page.locator('[data-part="auth-box"]');
const allowBtn = (page: Page) => box(page).getByRole("button", { name: "許す", exact: true });
const denyBtn = (page: Page) => box(page).getByRole("button", { name: "断る", exact: true });
const group = (page: Page) => box(page).getByRole("group", { name: LEGEND, exact: true });
const askRadio = (page: Page) => group(page).getByRole("radio", { name: /毎回確かめる/ });
const allRadio = (page: Page) => group(page).getByRole("radio", { name: /全部許可/ });
const warn = (page: Page) => box(page).locator('.k-callout[data-tone="warn"]');

async function openReady(page: Page, width = 1440): Promise<void> {
  await page.setViewportSize({ width, height: width < 768 ? 812 : 900 });
  expect((await page.goto(`/oauth/consent?request=${REQ}`))?.status()).toBe(200);
  await expect(box(page).getByRole("heading", { level: 1, name: "Claude を Kaname につなぐ" })).toBeVisible();
}

test("K1601-UI-001 既定は「毎回確かめる（今まで）」：丸 2 つと説明の字・知らせは出ない・許すの体に confirm_mode: ask", async ({
  page,
}) => {
  const m = await mockApi(page);
  await openReady(page);
  await expect(group(page).getByRole("radio")).toHaveCount(2);
  await expect(group(page).locator(".k-choice-text")).toHaveText([ASK_LABEL, ALL_LABEL]);
  await expect(group(page).locator(".k-choice-desc")).toHaveText([ASK_DETAIL, ALL_DETAIL]);
  await expect(askRadio(page)).toBeChecked();
  await expect(allRadio(page)).not.toBeChecked();
  await expect(warn(page)).toHaveCount(0);
  // 置き場：できることの並び（全部見る）の下・下の 3 行の箱の上
  const y = async (l: Locator) => (await l.boundingBox())!.y;
  expect(await y(group(page))).toBeGreaterThan(await y(box(page).locator(".k-consent-caps-all")));
  expect(await y(group(page))).toBeLessThan(await y(box(page).locator(".k-auth-note-box").last()));
  // 下の箱の字：「（確かめてから送る）」は外した（全部許可のつなぎでは確かめないので）
  await expect(box(page).locator(".k-auth-note-box").last()).toContainText(
    "設定の変更と人を招くのは、あなたの役割が許すときだけ",
  );
  await expect(box(page)).not.toContainText("確かめてから送る");
  await allowBtn(page).click();
  await expect.poll(() => m.claude).toEqual([ALLOW_TO]);
  await expect
    .poll(() => m.decides)
    .toEqual([{ request: REQ, decision: "allow", workspace_id: EB, confirm_mode: "ask" }]);
});

test("K1601-UI-002 「全部許可」を選ぶ：warn の知らせ（何が起きるか・このつなぎだけ・取り消せる所）が出る → 許すの体に confirm_mode: all", async ({
  page,
}) => {
  const m = await mockApi(page);
  await openReady(page);
  await allRadio(page).check();
  await expect(allRadio(page)).toBeChecked();
  await expect(askRadio(page)).not.toBeChecked();
  await expect(warn(page)).toHaveText(WARN);
  await expect(warn(page)).toHaveAttribute("role", "status");
  // 知らせは丸の下・下の 3 行の箱の上
  const y = async (l: Locator) => (await l.boundingBox())!.y;
  expect(await y(warn(page))).toBeGreaterThan(await y(group(page)));
  expect(await y(warn(page))).toBeLessThan(await y(box(page).locator(".k-auth-note-box").last()));
  await allowBtn(page).click();
  await expect.poll(() => m.claude).toEqual([ALLOW_TO]);
  await expect
    .poll(() => m.decides)
    .toEqual([{ request: REQ, decision: "allow", workspace_id: EB, confirm_mode: "all" }]);
});

test("K1601-UI-002 全部許可から「毎回確かめる」に戻す：知らせが消え、許すの体は confirm_mode: ask", async ({
  page,
}) => {
  const m = await mockApi(page);
  await openReady(page);
  await allRadio(page).check();
  await expect(warn(page)).toBeVisible();
  await askRadio(page).check();
  await expect(warn(page)).toHaveCount(0);
  await allowBtn(page).click();
  await expect.poll(() => m.claude).toEqual([ALLOW_TO]);
  await expect
    .poll(() => m.decides)
    .toEqual([{ request: REQ, decision: "allow", workspace_id: EB, confirm_mode: "ask" }]);
});

test("K1601-UI-002 全部許可を選んでから断る：体に confirm_mode も workspace_id も無い", async ({ page }) => {
  const m = await mockApi(page);
  await openReady(page);
  await allRadio(page).check();
  await expect(warn(page)).toBeVisible();
  await denyBtn(page).click();
  await expect.poll(() => m.claude).toEqual([DENY_TO]);
  await expect.poll(() => m.decides).toEqual([{ request: REQ, decision: "deny" }]);
});

for (const width of [375, 1440]) {
  test(`K1601-UI-003 幅 ${width}：丸 2 つと全部許可の知らせが箱からはみ出ない・頁の横溢れ 0`, async ({ page }) => {
    await mockApi(page);
    await openReady(page, width);
    await allRadio(page).check();
    await expect(warn(page)).toBeVisible();
    const outer = (await box(page).boundingBox())!;
    for (const [name, loc] of [
      ["丸の欄", group(page)],
      ["毎回確かめるの説明", group(page).locator(".k-choice-desc").first()],
      ["全部許可の説明", group(page).locator(".k-choice-desc").last()],
      ["知らせ", warn(page)],
    ] as const) {
      const b = (await loc.boundingBox())!;
      expect(b.x, `${name} の左`).toBeGreaterThanOrEqual(outer.x - 0.5);
      expect(b.x + b.width, `${name} の右`).toBeLessThanOrEqual(outer.x + outer.width + 0.5);
      expect(b.y + b.height, `${name} の下`).toBeLessThanOrEqual(outer.y + outer.height + 0.5);
    }
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(over).toBeLessThanOrEqual(0);
  });
}
