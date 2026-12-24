// v1.0.5 K-1515「Claude を Kaname につなぐ許可の画面（/oauth/consent）」の画面の試験（実 Chrome・実装より先に積む）。
//   正の絵：下絵 /dev/mock/f1/ai-consent*（写し .ticket-flow/out/v1.0.5/mock/shots/f1・決める人の確認 answer=8ea5aef1bf4b＝D-191.17）。
//   口（getOAuthConsent・decideOAuthConsent・getMe・signOut・getMySecurity・stepUp）は網の手前（page.route）で差し替える。
//   口の振る舞いと DB は K-1514 の試験（apps/api/test/features/F1/oauth-consent.test.ts）が本物の DB で持つ。getOAuthConsent の workspaces の
//   role・plan_name・closed_groups・connected は K-1514 の読む関数が持つ（P14・PM14）。この葉は読むだけで、形は K-1515 のチケットの「口の答え」。
//   戻り先（https://claude.ai/**）も網の手前で受け、移った URL を数える。移った後の画面を読む行は戻り先が 204（中身なし）を返し、
//   ブラウザは頁を移らない（HTML の決まり：204 の答えでは移りをやめる）。移りが終わらないまま頁を読む形（Playwright は移りの終わりを待って止まる）にしない。本人の Bridge（127.0.0.1:38617）は 404。
//   固定の待ちは使わない：答えを止める行は約束で止めて放す。行 ID は 11_tickets/K-1515.md の表に 1 対 1。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Locator, type Page, type Request, type Route } from "@playwright/test";
import type { FidelityPair } from "../../../../scripts/ci/fidelity_compare.mjs";
// 作り物の秘密の値は apps/web/test/_fake/secrets.ts に置いた物を使う（.gitleaks.toml が置き場だけを外す・K-328）
import { K363_STEP_PW, K363_WEB_TOKEN } from "../../test/_fake/secrets";
import { expectArrived } from "../_lib/arrive";
import { expectDisabled } from "../_lib/hydrated";
import { ROOT } from "./kit";
import { AUTH_PAIRS, MATCH_WIDTHS, matchMock, type MatchOptions } from "./stage2-match";

test.use({ timezoneId: "Asia/Tokyo" });

const REQ = "15150000-0000-4000-8000-000000001515";
const EB = "e0000000-0000-4000-8000-00000000eb15";
const KS = "c0000000-0000-4000-8000-00000000c515";
const PATH = "/api/v1/auth/oauth/consent";
const HERE_PATH = `/oauth/consent?request=${REQ}`;
const LOGIN_NEXT = `/oauth/consent?request=${REQ}`;
const CODE = `kmc_${"A".repeat(43)}`;
const ISS = encodeURIComponent("https://api.kaname.test");
const ALLOW_TO = `https://claude.ai/api/mcp/auth_callback?code=${CODE}&state=st-1515&iss=${ISS}`;
const DENY_TO = `https://claude.ai/api/mcp/auth_callback?error=access_denied&state=st-1515&iss=${ISS}`;

const ROLE_OFF = "閲覧のみの役割ではできません";
const PLAN_OFF = "今のプランでは使えません。ワークスペースの管理者に聞いてください";
const FAILED = "つなげませんでした。少し待って、もう一度「許す」を押してください";
const DENY_FAILED = "断れませんでした。少し待って、もう一度「断る」を押してください";
const AGAIN =
  "Claude は前にもこのワークスペースにつないでいます。許すと、つなぎがもう 1 つ増えます。前のつなぎは 自分の設定 › つないだ AI で取り消せます";
const DCR = "この AI の名前は AI が名乗った物で、Kaname は確かめていません";
const NO_WS_TITLE = "このアカウントには、AI をつなげるワークスペースがありません";
const NO_WS_BODY = "取引先として入っているワークスペースと、止められたワークスペースにはつなげません";
const READ_FAILED = "つなぐ頼みを読めませんでした";
const STEP_REASON = "Claude をつなぐ前に、本人か確かめます";
const BAD_BODY = "頼みの中身が Kaname に登録された AI と合いません。Claude の画面から、もう一度つなぎ直してください";

const ERRORS = (
  JSON.parse(readFileSync(join(ROOT, "07_qa/test-specs/errors.json"), "utf8")) as {
    errors: { id: string; message: string }[];
  }
).errors;
const msg = (id: string): string => ERRORS.find((e) => e.id === id)?.message ?? `(${id} が errors.json に無い)`;

type Reply = { status: number; body: unknown };
const ok = (data: unknown, status = 200): Reply => ({ status, body: { data, meta: {} } });
const err = (status: number, code: string, message?: string): Reply => ({
  status,
  body: { error: code.toLowerCase(), code, ...(message ? { message } : {}) },
});

interface Ws {
  id: string;
  name: string;
  current: boolean;
  role: string;
  plan_name: string | null;
  closed_groups: unknown[];
  connected: boolean;
}
const ws = (over: Partial<Ws> = {}): Ws => ({
  id: EB,
  name: "ENGINE BASE",
  current: true,
  role: "admin",
  plan_name: "チームプラン",
  closed_groups: [],
  connected: false,
  ...over,
});
const KS_VIEWER = ws({ id: KS, name: "北星デザイン", current: false, role: "viewer" });
const CIMD = "https://claude.ai/oauth/claude.json";
const CLIENT = { id: CIMD, name: "Claude", uri: null, kind: "cimd", redirect_host: "claude.ai" };
const consent = (workspaces: Ws[], client: Record<string, unknown> = CLIENT) => ({
  request_id: REQ,
  client,
  scope: "kaname",
  expires_at: "2026-12-06T10:10:00Z",
  workspaces,
});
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
const PASSWORD_ONLY = { passkeys: [], has_password: true, two_factor: false, backup_codes_left: null };

interface Gate {
  wait: Promise<void>;
  release: () => void;
}
const gate = (): Gate => {
  let release = () => {};
  const wait = new Promise<void>((r) => (release = r));
  return { wait, release };
};

interface Mock {
  reads: string[];
  meReads: number;
  decides: Record<string, unknown>[];
  stepUps: Record<string, unknown>[];
  signOuts: number;
  claude: string[];
  /** 次の答え（1 回ずつ前から使う）。空なら既定 */
  read: Reply[];
  me: Reply[];
  decide: (Reply | "abort")[];
  /** 答えを止める（放すまで答えない） */
  holdRead: Gate | null;
  holdDecide: Gate | null;
  /** 戻り先が 204 を返す（location.assign は 1 回呼ばれて口の記録に残るが、頁は移らず「許した・断った」の画面が読める） */
  stayClaude: boolean;
  /** 既定の答え */
  consent: Reply;
  stepUpNeeded: boolean;
}

async function mockApi(
  page: Page,
  o: { workspaces?: Ws[]; client?: Record<string, unknown>; token?: boolean } = {},
): Promise<Mock> {
  const m: Mock = {
    reads: [],
    meReads: 0,
    decides: [],
    stepUps: [],
    signOuts: 0,
    claude: [],
    read: [],
    me: [],
    decide: [],
    holdRead: null,
    holdDecide: null,
    stayClaude: false,
    consent: ok(consent(o.workspaces ?? [ws()], o.client ?? CLIENT)),
    stepUpNeeded: false,
  };
  // ログインの画面では印を置かない（addInitScript は移るたびに動く。「別のアカウントにする」で消した印を置き直さない・K1515-UI-024）
  if (o.token !== false)
    await page.addInitScript((t) => {
      if (window.location.pathname !== "/login") window.localStorage.setItem("kaname.token", t);
    }, K363_WEB_TOKEN);
  await page.route(/127\.0\.0\.1:38617/, (route) => route.fulfill({ status: 404, body: "" }));
  await page.route(/^https:\/\/claude\.ai\//, async (route: Route) => {
    m.claude.push(route.request().url());
    if (m.stayClaude) return route.fulfill({ status: 204, body: "" });
    await route.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><p>claude</p>" });
  });
  await page.route(/\/api\/(v1|auth-ext|auth)\//, async (route: Route, req: Request) => {
    const u = new URL(req.url());
    const p = u.pathname;
    const method = req.method();
    let r: Reply | "abort" = err(404, "NOT_FOUND");
    if (method === "GET" && p === PATH) {
      m.reads.push(u.searchParams.get("request") ?? "");
      if (m.holdRead) await m.holdRead.wait;
      r = o.token === false ? err(401, "UNAUTHENTICATED") : (m.read.shift() ?? m.consent);
    } else if (method === "POST" && p === PATH) {
      m.decides.push((req.postDataJSON() as Record<string, unknown> | null) ?? {});
      if (m.holdDecide) await m.holdDecide.wait;
      const body = m.decides[m.decides.length - 1]!;
      const next = m.decide.shift();
      if (next) r = next;
      else if (m.stepUpNeeded && body["decision"] === "allow")
        r = err(403, "STEP_UP_REQUIRED", "本人確認を取り直してから");
      else r = ok({ redirect_to: body["decision"] === "allow" ? ALLOW_TO : DENY_TO });
    } else if (method === "GET" && p === "/api/v1/me") {
      m.meReads += 1;
      r = o.token === false ? err(401, "UNAUTHENTICATED") : (m.me.shift() ?? ok(ME));
    } else if (method === "POST" && p === "/api/v1/auth/sign-out") {
      m.signOuts += 1;
      r = ok({ signed_out: true });
    } else if (method === "GET" && p === "/api/v1/me/security") {
      r = ok({ ...PASSWORD_ONLY, two_factor_required: false, mfa_pending: false });
    } else if (method === "POST" && p === "/api/v1/auth/step-up") {
      m.stepUps.push((req.postDataJSON() as Record<string, unknown> | null) ?? {});
      m.stepUpNeeded = false;
      r = ok({ step_up_at: new Date().toISOString() }, 201);
    }
    if (r === "abort") return route.abort("failed");
    await route.fulfill({ status: r.status, contentType: "application/json", body: JSON.stringify(r.body) });
  });
  return m;
}

const box = (page: Page) => page.locator('[data-part="auth-box"]');
const allowBtn = (page: Page) => box(page).getByRole("button", { name: "許す", exact: true });
const denyBtn = (page: Page) => box(page).getByRole("button", { name: "断る", exact: true });
const caps = (page: Page) => page.getByRole("list", { name: "Claude ができること", exact: true });
const capsAll = (page: Page) => page.getByRole("list", { name: "Claude ができること（全部）", exact: true });
const rowOf = (list: Locator, label: string) => list.getByRole("listitem").filter({ hasText: new RegExp(`^${label}`) });
const capRow = (page: Page, label: string) => rowOf(caps(page), label);
const allRow = (page: Page, label: string) => rowOf(capsAll(page), label);

async function open(page: Page, width = 1440, path = HERE_PATH): Promise<void> {
  await page.setViewportSize({ width, height: width < 768 ? 812 : 900 });
  expect((await page.goto(path))?.status()).toBe(200);
}
/** 「Kaname を開く」を押すと最初に移る道が / */
async function openHome(page: Page): Promise<void> {
  const navs: string[] = [];
  page.on("framenavigated", (f) => {
    if (f === page.mainFrame()) navs.push(new URL(f.url()).pathname);
  });
  await box(page).getByRole("button", { name: "Kaname を開く", exact: true }).click();
  await expect.poll(() => navs[0]).toBe("/");
}
async function openReady(page: Page, width = 1440): Promise<void> {
  await open(page, width);
  await expect(box(page).getByRole("heading", { level: 1, name: "Claude を Kaname につなぐ" })).toBeVisible();
}

// ---------------------------------------------------------------- 下絵との突き合わせ

/** 入口の箱の役に、この画面だけの役（誰の行・見出し・できることの行・全部見る・選ぶ欄）を足す。下絵のクラスは .k-v105-*、本番は .k-consent-* */
const PICK = '[data-part="auth-box"] .k-choice-group';
const TEXT = ["x", "y", "width", "font-size", "font-weight", "color", "line-height", "texts"];
const CONSENT_PAIRS: FidelityPair[] = [
  ...AUTH_PAIRS,
  ...(
    [
      ["who", ".k-v105-who", ".k-consent-who", ["x", "y", "width", "height", "border-top-color", "texts"]],
      ["caps-h", ".k-v105-h", ".k-consent-h", TEXT],
      ["cap", ".k-v105-cap", ".k-consent-cap", [...TEXT, "height"]],
      ["cap-off", ".k-v105-cap[data-off]", ".k-consent-cap[data-off]", ["color", "texts"]],
      ["caps-all", ".k-v105-caps-all > summary", ".k-consent-caps-all > summary", TEXT],
      ["ws-pick", PICK, PICK, ["x", "y", "width", "texts"]],
    ] as const
  ).map(([role, canvas, app, props]) => ({ name: role, role, canvas, app, props: [...props] })),
];

async function ready(p: Page, w: number, workspaces: Ws[]): Promise<void> {
  await mockApi(p, { workspaces });
  await openReady(p, w);
}
/** 本番の画面を下絵の状態にする手順（下絵の値：高本 聖斗・ENGINE BASE〔管理者・チームプラン〕・北星デザイン〔閲覧のみ・チームプラン〕・Claude（claude.ai）） */
const DRIVE: Record<string, { go: (p: Page, w: number) => Promise<void>; skip?: string[] }> = {
  "ai-consent": { go: (p, w) => ready(p, w, [ws()]) },
  "ai-consent-pick-ws": { go: (p, w) => ready(p, w, [ws(), KS_VIEWER]) },
  "ai-consent-viewer": { go: (p, w) => ready(p, w, [{ ...KS_VIEWER, current: true }]) },
  "ai-consent-plan-off": { go: (p, w) => ready(p, w, [ws({ closed_groups: ["run"] })]) },
  // 知らせの字は AGAIN_TEXT が正（P21・決め D-191.21＝answer=8ea5aef1bf4b）。下絵の字は PM が AGAIN_TEXT に直す。比べは外さない
  "ai-consent-again": { go: (p, w) => ready(p, w, [ws({ connected: true })]) },
  "ai-consent-busy": {
    go: async (p, w) => {
      const m = await mockApi(p);
      m.holdDecide = gate();
      await openReady(p, w);
      await allowBtn(p).click();
      await expect(allowBtn(p)).toHaveAttribute("aria-busy", "true");
    },
  },
  "ai-consent-failed": {
    go: async (p, w) => {
      const m = await mockApi(p);
      m.decide.push(err(503, "E-PAGE-003", msg("E-PAGE-003")));
      await openReady(p, w);
      await allowBtn(p).click();
      await expect(box(p).getByRole("alert")).toHaveText(FAILED);
    },
  },
  "ai-consent-allowed": {
    go: async (p, w) => {
      const m = await mockApi(p);
      m.stayClaude = true;
      await openReady(p, w);
      await allowBtn(p).click();
      await expect(box(p).getByRole("status").filter({ hasText: "Claude をつなぎました" })).toBeVisible();
    },
  },
  "ai-consent-denied": {
    go: async (p, w) => {
      const m = await mockApi(p);
      m.stayClaude = true;
      await openReady(p, w);
      await denyBtn(p).click();
      await expect(box(p).getByRole("alert").filter({ hasText: "Claude をつなぎませんでした" })).toBeVisible();
    },
  },
  "ai-consent-bad": {
    go: async (p, w) => {
      await mockApi(p);
      await open(p, w, "/oauth/consent?error=invalid_client");
      await expect(box(p).getByText("このつなぐ頼みは使えません")).toBeVisible();
    },
  },
  "ai-consent-expired": {
    go: async (p, w) => {
      const m = await mockApi(p);
      m.read.push(err(404, "E-AUTH-024", "この接続の手続きは時間が過ぎたか、もう済んでいます"));
      await open(p, w);
      await expect(box(p).getByText("つなぐ頼みの時間が過ぎました")).toBeVisible();
    },
  },
};

for (const [id, d] of Object.entries(DRIVE)) {
  for (const w of MATCH_WIDTHS) {
    test(`K1515-UI-001 ${id} 幅 ${w}：本番が下絵 /dev/mock/f1/${id} と同じ役の値（入口の箱・誰の行・できることの行・全部見る・選ぶ欄・px は ±2）`, async ({
      browser,
    }) => {
      const opts: MatchOptions = { pairs: CONSENT_PAIRS, ...(d.skip ? { skip: d.skip } : {}) };
      const { rows, bad } = await matchMock(browser, id, w, (p) => d.go(p, w), opts);
      expect(rows.length, "比べた役が 1 つも無い").toBeGreaterThan(1);
      expect(bad, bad.join("\n")).toEqual([]);
    });
  }
}

// ---------------------------------------------------------------- 開く・読む

// 下絵 ai-consent-checking は見出しが無く matchMock（下絵の h1〜h3 を待つ）で比べられないので、枠（foot="help"）と箱の中の BrandLoading をここで見る
test("K1515-UI-002 答え待ちは箱の中に「確かめています…」・下は「困ったとき」だけ・ボタン無し", async ({ page }) => {
  const m = await mockApi(page);
  m.holdRead = gate();
  await open(page);
  await expect(box(page).locator('[data-state="loading"]')).toContainText("確かめています…");
  const foot = page.locator(".k-auth-foot");
  await expect(foot.getByRole("link")).toHaveText(["困ったとき"]);
  await expect(allowBtn(page)).toHaveCount(0);
  await expect(denyBtn(page)).toHaveCount(0);
  m.holdRead.release();
  await expect(box(page).getByRole("heading", { level: 1, name: "Claude を Kaname につなぐ" })).toBeVisible();
});

test("K1515-UI-003 口 2 本を 1 回ずつ・リード・誰の行・ワークスペース・3 行 ✓・全部見る", async ({ page }) => {
  const m = await mockApi(page);
  await openReady(page);
  await expect(box(page).locator(".k-auth-lead").first()).toHaveText(
    "Claude（claude.ai）が、あなたの名前で Kaname を使えるようにします",
  );
  const who = box(page).locator(".k-consent-who");
  await expect(who).toContainText("高本 聖斗");
  await expect(who).toContainText("takamoto@engine-base.example");
  await expect(who.getByRole("link", { name: "別のアカウントにする" })).toBeVisible();
  await expect(box(page).getByText("ワークスペース ENGINE BASE（管理者 ・ チームプラン）で使います")).toBeVisible();
  await expect(box(page).getByRole("heading", { name: "Claude ができること（今の役割とプランで）" })).toBeVisible();
  const rows = caps(page).locator(":scope > .k-consent-cap");
  await expect(rows).toHaveCount(3);
  await expect(caps(page).locator(":scope > .k-consent-cap[data-off]")).toHaveCount(0);
  await expect(box(page).locator(".k-consent-caps-all > summary")).toHaveText("できることを全部見る（12）");
  await expect.poll(() => m.reads).toEqual([REQ]);
  await expect.poll(() => m.meReads).toBe(1);
  expect(m.decides).toEqual([]);
});

test("K1515-UI-004 全部見る（12）を開くと 12 行が決めた順と説明の字", async ({ page }) => {
  await mockApi(page);
  await openReady(page);
  await box(page).locator(".k-consent-caps-all > summary").click();
  const items = capsAll(page).getByRole("listitem");
  await expect(items).toHaveCount(12);
  const want: [string, string][] = [
    ["見る", "チケットの一覧・1 本・探す・つながり・決定・依頼・人の一覧"],
    ["作る", "チケット・下書き・決定・確認項目を作る"],
    ["更新", "チケットの項目・本文・完了・つながり・成果物を直す"],
    ["話す", "スレッドに書く・直す・依頼に返事をする"],
    ["記録", "操作の記録・本文の版・実行の記録を読む"],
    ["渡す", "渡す・受ける・断る・引き取る・ゲストに見せる"],
    ["実行", "Claude がチケットの仕事をして、結果と記録を書く"],
    ["知識", "ナレッジを読む・書く・共有する"],
    ["会話", "自分の AI との会話を読む・整理する"],
    ["自分", "知らせ・お知らせ・保存した見方・自分の設定"],
    ["設定の読み", "グループ・種別・段・追加項目・会社の設定を読む"],
    ["設定の変更", "設定を作る・直す・人を招く（役割が許すときだけ）"],
  ];
  for (let i = 0; i < want.length; i++) {
    await expect(items.nth(i)).toHaveText(`${want[i]![0]}${want[i]![1]}`);
  }
});

test("K1515-UI-005 2 つ：選ぶ欄・current が選ばれ、閲覧のみを選ぶと 2 行が灰と訳", async ({ page }) => {
  await mockApi(page, { workspaces: [ws(), KS_VIEWER] });
  await openReady(page);
  const group = page.getByRole("group", { name: "どのワークスペースで使うか" });
  await expect(group.getByRole("radio")).toHaveCount(2);
  await expect(group).toContainText("管理者 ・ チームプラン");
  await expect(group).toContainText("閲覧のみ ・ チームプラン");
  await expect(group.getByRole("radio", { name: /ENGINE BASE/ })).toBeChecked();
  await expect(caps(page).locator(":scope > .k-consent-cap[data-off]")).toHaveCount(0);
  await group.getByRole("radio", { name: /北星デザイン/ }).check();
  await expect(capRow(page, "見る")).not.toHaveAttribute("data-off", /.*/);
  await expect(capRow(page, "作る・直す・話す・渡す")).toHaveAttribute("data-off", "");
  await expect(capRow(page, "作る・直す・話す・渡す")).toContainText(ROLE_OFF);
  await expect(capRow(page, "仕事をする")).toHaveAttribute("data-off", "");
  await expect(capRow(page, "仕事をする")).toContainText(ROLE_OFF);
});

test("K1515-UI-006 2 つでどれも current でない：先頭が選ばれている", async ({ page }) => {
  await mockApi(page, { workspaces: [ws({ current: false }), KS_VIEWER] });
  await openReady(page);
  const group = page.getByRole("group", { name: "どのワークスペースで使うか" });
  await expect(group.getByRole("radio", { name: /ENGINE BASE/ })).toBeChecked();
  await expect(group.getByRole("radio", { name: /北星デザイン/ })).not.toBeChecked();
});

test("K1515-UI-007 閲覧のみの 1 つ：ワークスペースの行・全部見るの 5 つは ✓・7 つは灰と訳", async ({ page }) => {
  await mockApi(page, { workspaces: [{ ...KS_VIEWER, current: true }] });
  await openReady(page);
  await expect(box(page).getByText("ワークスペース 北星デザイン（閲覧のみ ・ チームプラン）で使います")).toBeVisible();
  await box(page).locator(".k-consent-caps-all > summary").click();
  for (const on of ["見る", "記録", "会話", "自分", "設定の読み"]) {
    await expect(allRow(page, on)).not.toHaveAttribute("data-off", /.*/);
  }
  for (const off of ["作る", "更新", "話す", "渡す", "実行", "知識", "設定の変更"]) {
    await expect(allRow(page, off)).toHaveAttribute("data-off", "");
    await expect(allRow(page, off)).toContainText(ROLE_OFF);
  }
});

test("K1515-UI-008 プランで run 閉じ／talk 閉じ：灰とプランの訳・（一部は …）", async ({ page }) => {
  const m = await mockApi(page, { workspaces: [ws({ closed_groups: ["run"] })] });
  await openReady(page);
  await expect(capRow(page, "仕事をする")).toHaveAttribute("data-off", "");
  await expect(capRow(page, "仕事をする")).toContainText(PLAN_OFF);
  await box(page).locator(".k-consent-caps-all > summary").click();
  await expect(allRow(page, "実行")).toHaveAttribute("data-off", "");
  await expect(allRow(page, "実行")).toContainText(PLAN_OFF);

  m.consent = ok(consent([ws({ closed_groups: ["talk"] })]));
  await page.reload();
  await expect(capRow(page, "作る・直す・話す・渡す")).not.toHaveAttribute("data-off", /.*/);
  await expect(capRow(page, "作る・直す・話す・渡す")).toContainText(
    `あなたの役割でできる範囲で、チケット・ナレッジ・設定を変える（一部は ${PLAN_OFF}）`,
  );
  await box(page).locator(".k-consent-caps-all > summary").click();
  await expect(capsAll(page).locator(".k-consent-cap[data-off]")).toHaveCount(1);
  await expect(allRow(page, "話す")).toHaveAttribute("data-off", "");
});

test("K1515-UI-009 前にもつないでいる：誰の行の上に知らせ・選び直すと消える", async ({ page }) => {
  await mockApi(page, { workspaces: [ws({ connected: true }), KS_VIEWER] });
  await openReady(page);
  const note = box(page).locator(".k-auth-note-box").filter({ hasText: AGAIN });
  await expect(note).toBeVisible();
  const noteY = (await note.boundingBox())!.y;
  const whoY = (await box(page).locator(".k-consent-who").boundingBox())!.y;
  expect(noteY).toBeLessThan(whoY);
  await page
    .getByRole("group", { name: "どのワークスペースで使うか" })
    .getByRole("radio", { name: /北星デザイン/ })
    .check();
  await expect(box(page).getByText(AGAIN)).toHaveCount(0);
});

test("K1515-UI-010 名乗りの AI（dcr）：名前・戻り先・知らせ。cimd では知らせ無し", async ({ page }) => {
  const m = await mockApi(page, {
    client: { id: "kac_x", name: "Claude Code", uri: null, kind: "dcr", redirect_host: "localhost:33418" },
  });
  await open(page);
  await expect(box(page).getByRole("heading", { level: 1, name: "Claude Code を Kaname につなぐ" })).toBeVisible();
  await expect(box(page).locator(".k-auth-lead").first()).toHaveText(
    "Claude Code（localhost:33418）が、あなたの名前で Kaname を使えるようにします",
  );
  await expect(box(page).locator(".k-auth-note-box").filter({ hasText: DCR })).toBeVisible();
  m.consent = ok(consent([ws()]));
  await page.reload();
  await expect(box(page).getByRole("heading", { level: 1, name: "Claude を Kaname につなぐ" })).toBeVisible();
  await expect(box(page).getByText(DCR)).toHaveCount(0);
});

// ---------------------------------------------------------------- 許す・断る

test("K1515-UI-011 許す：体・答え待ちの形・つなぎました・戻り先へ 1 回字のまま", async ({ page }) => {
  const m = await mockApi(page);
  m.holdDecide = gate();
  m.stayClaude = true;
  await openReady(page);
  await allowBtn(page).click();
  await expect(allowBtn(page)).toHaveAttribute("aria-busy", "true");
  await expectDisabled(denyBtn(page));
  m.holdDecide.release();
  await expect(box(page).getByRole("status").filter({ hasText: "Claude をつなぎました" })).toBeVisible();
  await expect(box(page)).toContainText("Claude の画面に戻ります。戻らないときは、下のボタンを押してください");
  await expect(box(page).getByRole("button", { name: "Claude に戻る", exact: true })).toBeVisible();
  // 描いたら location.assign(redirect_to) を 1 回：戻り先の口の記録が 1 つで字のまま同じ（頁は 204 で移らない）
  await expect.poll(() => m.claude).toEqual([ALLOW_TO]);
  await expect.poll(() => m.decides).toEqual([{ request: REQ, decision: "allow", workspace_id: EB }]);
  await expect(box(page).getByRole("status").filter({ hasText: "Claude をつなぎました" })).toBeVisible();
  await expect.poll(() => m.claude).toEqual([ALLOW_TO]);
});

test("K1515-UI-012 2 つで北星デザインを選んで許す：体の workspace_id が北星デザイン", async ({ page }) => {
  const m = await mockApi(page, { workspaces: [ws(), ws({ id: KS, name: "北星デザイン", current: false })] });
  await openReady(page);
  await page
    .getByRole("group", { name: "どのワークスペースで使うか" })
    .getByRole("radio", { name: /北星デザイン/ })
    .check();
  await allowBtn(page).click();
  await expect.poll(() => m.claude).toEqual([ALLOW_TO]);
  await expect.poll(() => m.decides).toEqual([{ request: REQ, decision: "allow", workspace_id: KS }]);
});

test("K1515-UI-013 答え待ちの間に 許す を 3 回押しても送るのは 1 回", async ({ page }) => {
  const m = await mockApi(page);
  m.holdDecide = gate();
  await openReady(page);
  await allowBtn(page).evaluate((b: HTMLButtonElement) => {
    b.click();
    b.click();
    b.click();
  });
  await expect(allowBtn(page)).toHaveAttribute("aria-busy", "true");
  await expect.poll(() => m.decides.length).toBe(1);
  m.holdDecide.release();
  await expect.poll(() => m.claude).toEqual([ALLOW_TO]);
  await expect.poll(() => m.decides.length).toBe(1);
});

test("K1515-UI-013 断るを 3 回押しても 1 回・断る が aria-busy で 許す は押せない", async ({ page }) => {
  const m = await mockApi(page);
  m.holdDecide = gate();
  await openReady(page);
  await denyBtn(page).evaluate((b: HTMLButtonElement) => {
    b.click();
    b.click();
    b.click();
  });
  await expect(denyBtn(page)).toHaveAttribute("aria-busy", "true");
  await expectDisabled(allowBtn(page));
  await expect.poll(() => m.decides.length).toBe(1);
  m.holdDecide.release();
  await expect.poll(() => m.claude).toEqual([DENY_TO]);
  await expect.poll(() => m.decides).toEqual([{ request: REQ, decision: "deny" }]);
});

test("K1515-UI-013 許すの答え待ちに 断る を押しても送るのは許すの 1 回", async ({ page }) => {
  const m = await mockApi(page);
  m.holdDecide = gate();
  await openReady(page);
  await page.evaluate(() => {
    const btns = [...document.querySelectorAll<HTMLButtonElement>('[data-part="auth-box"] button')];
    const by = (t: string) => btns.find((b) => b.textContent?.trim() === t);
    by("許す")?.click();
    by("断る")?.click();
  });
  await expect(allowBtn(page)).toHaveAttribute("aria-busy", "true");
  await expect.poll(() => m.decides.length).toBe(1);
  m.holdDecide.release();
  await expect.poll(() => m.claude).toEqual([ALLOW_TO]);
  await expect.poll(() => m.decides).toEqual([{ request: REQ, decision: "allow", workspace_id: EB }]);
});

test("K1515-UI-014 断る：体（workspace_id 無し）・つなぎませんでした・戻り先へ", async ({ page }) => {
  const m = await mockApi(page);
  m.stayClaude = true;
  await openReady(page);
  await denyBtn(page).click();
  await expect(box(page).getByRole("alert").filter({ hasText: "Claude をつなぎませんでした" })).toBeVisible();
  await expect(box(page)).toContainText("Claude には何も渡していません。Claude の画面に戻ります");
  await expect.poll(() => m.claude).toEqual([DENY_TO]);
  await expect.poll(() => m.decides).toEqual([{ request: REQ, decision: "deny" }]);
  await expect.poll(() => m.claude).toEqual([DENY_TO]);
});

for (const [name, reply] of [
  ["503", err(503, "E-PAGE-003", msg("E-PAGE-003"))],
  ["429", err(429, "E-LIM-005")],
  ["422", err(422, "VALIDATION_ERROR")],
  ["網が切れる", "abort"],
] as const) {
  test(`K1515-UI-015 許すが ${name}：赤の知らせ・許す と 断る は押せる・押し直すと 2 回目を送って移る`, async ({
    page,
  }) => {
    const m = await mockApi(page);
    m.decide.push(reply);
    await openReady(page);
    await allowBtn(page).click();
    await expect(box(page).getByRole("alert")).toHaveText(FAILED);
    await expect(allowBtn(page)).toBeEnabled();
    await expect(denyBtn(page)).toBeEnabled();
    expect(m.claude).toEqual([]);
    await allowBtn(page).click();
    await expect.poll(() => m.claude).toEqual([ALLOW_TO]);
    await expect.poll(() => m.decides.length).toBe(2);
  });
}

test("K1515-UI-016 断るが 503：赤の知らせ（断れませんでした）・押し直すと移る", async ({ page }) => {
  const m = await mockApi(page);
  m.decide.push(err(503, "E-PAGE-003", msg("E-PAGE-003")));
  await openReady(page);
  await denyBtn(page).click();
  await expect(box(page).getByRole("alert")).toHaveText(DENY_FAILED);
  expect(m.claude).toEqual([]);
  await denyBtn(page).click();
  await expect.poll(() => m.claude).toEqual([DENY_TO]);
  await expect
    .poll(() => m.decides)
    .toEqual([
      { request: REQ, decision: "deny" },
      { request: REQ, decision: "deny" },
    ]);
});

for (const which of ["頼み", "getMe"] as const) {
  test(`K1515-UI-017 ${which}の読みが 503：読めない知らせと正本 E-PAGE-003 の文。「もう一度読む」で 2 本を読み直し普通の形`, async ({
    page,
  }) => {
    const m = await mockApi(page);
    if (which === "頼み") m.read.push(err(503, "E-PAGE-003", msg("E-PAGE-003")));
    else m.me.push(err(503, "E-PAGE-003", msg("E-PAGE-003")));
    await open(page);
    await expect(box(page).getByRole("alert").filter({ hasText: READ_FAILED })).toBeVisible();
    await expect(box(page)).toContainText(msg("E-PAGE-003"));
    await expect(allowBtn(page)).toHaveCount(0);
    await box(page).getByRole("button", { name: "もう一度読む", exact: true }).click();
    await expect(box(page).getByRole("heading", { level: 1, name: "Claude を Kaname につなぐ" })).toBeVisible();
    await expect.poll(() => m.reads).toEqual([REQ, REQ]);
    await expect.poll(() => m.meReads).toBe(2);
  });
}

test("K1515-UI-018 許すが STEP_UP_REQUIRED：取り直し → 同じ体を 1 回送り直す", async ({ page }) => {
  const m = await mockApi(page);
  m.stepUpNeeded = true;
  await openReady(page);
  await allowBtn(page).click();
  const dlg = page.getByRole("dialog", { name: "本人か確かめます" });
  await expect(dlg).toBeVisible();
  await expect(dlg).toContainText(STEP_REASON);
  expect(m.claude).toEqual([]);
  await dlg.getByLabel("パスワード", { exact: true }).fill(K363_STEP_PW);
  await dlg.getByRole("button", { name: "確かめる", exact: true }).click();
  await expect.poll(() => m.claude).toEqual([ALLOW_TO]);
  await expect.poll(() => m.stepUps).toEqual([{ password: K363_STEP_PW }]);
  const body = { request: REQ, decision: "allow", workspace_id: EB };
  await expect.poll(() => m.decides).toEqual([body, body]);
});

test("K1515-UI-018 取り直しの小窓で「やめる」：何も送らず、ボタンは押せる", async ({ page }) => {
  const m = await mockApi(page);
  m.stepUpNeeded = true;
  await openReady(page);
  await allowBtn(page).click();
  const dlg = page.getByRole("dialog", { name: "本人か確かめます" });
  await expect(dlg).toBeVisible();
  await dlg.getByRole("button", { name: "やめる", exact: true }).click();
  await expect(dlg).toHaveCount(0);
  await expect(allowBtn(page)).toBeEnabled();
  await expect.poll(() => m.decides.length).toBe(1);
  expect(m.stepUps).toEqual([]);
  expect(m.claude).toEqual([]);
});

test("K1515-UI-019 ワークスペースが 0：知らせ・断って戻る・許す は無い", async ({ page }) => {
  const m = await mockApi(page, { workspaces: [] });
  await open(page);
  await expect(box(page).getByRole("alert").filter({ hasText: NO_WS_TITLE })).toBeVisible();
  await expect(box(page)).toContainText(NO_WS_BODY);
  await expect(allowBtn(page)).toHaveCount(0);
  await box(page).getByRole("button", { name: "断って Claude に戻る", exact: true }).click();
  await expect.poll(() => m.claude).toEqual([DENY_TO]);
  await expect.poll(() => m.decides).toEqual([{ request: REQ, decision: "deny" }]);
});

// ---------------------------------------------------------------- 守り・入口

for (const path of [
  "/oauth/consent?error=invalid_client",
  "/oauth/consent?error=invalid_redirect_uri",
  "/oauth/consent",
  "/oauth/consent?request=abc",
]) {
  test(`K1515-UI-020 使えない頼み ${path}：「このつなぐ頼みは使えません」で口を 1 本も呼ばない`, async ({ page }) => {
    const m = await mockApi(page);
    await open(page, 1440, path);
    await expect(box(page).getByRole("alert").filter({ hasText: "このつなぐ頼みは使えません" })).toBeVisible();
    await expect(box(page)).toContainText(BAD_BODY);
    expect(m.reads).toEqual([]);
    expect(m.meReads).toBe(0);
    expect(m.decides).toEqual([]);
  });
}

for (const [name, reply] of [
  ["読みが 422", err(422, "VALIDATION_ERROR")],
  ["読みが 200 で client 無し", ok({ ...consent([ws()]), client: undefined })],
] as const) {
  test(`K1515-UI-020 ${name}：「このつなぐ頼みは使えません」・送りは 0・「Kaname を開く」で / へ`, async ({ page }) => {
    const m = await mockApi(page);
    m.read.push(reply);
    await open(page);
    await expect(box(page).getByRole("alert").filter({ hasText: "このつなぐ頼みは使えません" })).toBeVisible();
    await expect(box(page)).toContainText(BAD_BODY);
    await expect(allowBtn(page)).toHaveCount(0);
    await openHome(page);
    expect(m.decides).toEqual([]);
    expect(m.claude).toEqual([]);
  });
}

test("K1515-UI-020 答えの redirect_to が javascript: のとき、許した後も移らず使えない頼みの形", async ({ page }) => {
  const m = await mockApi(page);
  m.decide.push(ok({ redirect_to: "javascript:alert(1)" }));
  await openReady(page);
  await allowBtn(page).click();
  await expect(box(page).getByRole("alert").filter({ hasText: "このつなぐ頼みは使えません" })).toBeVisible();
  expect(new URL(page.url()).pathname).toBe("/oauth/consent");
  expect(m.claude).toEqual([]);
});

test("K1515-UI-021 頼みの読みが 404 E-AUTH-024：時間が過ぎた形・「Kaname を開く」で / へ", async ({ page }) => {
  const m = await mockApi(page);
  m.read.push(err(404, "E-AUTH-024", "この接続の手続きは時間が過ぎたか、もう済んでいます"));
  await open(page);
  await expect(box(page).getByRole("alert").filter({ hasText: "つなぐ頼みの時間が過ぎました" })).toBeVisible();
  await expect(box(page)).toContainText("Claude の画面に戻って、もう一度 Kaname をつないでください");
  await openHome(page);
  expect(m.claude).toEqual([]);
});

test("K1515-UI-021 許すが 404 E-AUTH-024：時間が過ぎた形・戻り先へ移らない", async ({ page }) => {
  const m = await mockApi(page);
  m.decide.push(err(404, "E-AUTH-024", "この接続の手続きは時間が過ぎたか、もう済んでいます"));
  await openReady(page);
  await allowBtn(page).click();
  await expect(box(page).getByRole("alert").filter({ hasText: "つなぐ頼みの時間が過ぎました" })).toBeVisible();
  expect(m.claude).toEqual([]);
});

test("K1515-UI-022 印が無い（読みが 401）：ログインへ。next は同じ頼みの道", async ({ page }) => {
  await mockApi(page, { token: false });
  await open(page);
  await expectArrived(page, (u) => u.pathname === "/login" && u.searchParams.get("next") === LOGIN_NEXT);
});

test("K1515-UI-023 許すが 403 E-AUTH-025：口の文の赤の知らせ・ボタンは押せる・移らない", async ({ page }) => {
  const m = await mockApi(page);
  m.decide.push(err(403, "E-AUTH-025", "このワークスペースには AI をつなげません"));
  await openReady(page);
  await allowBtn(page).click();
  await expect(box(page).getByRole("alert")).toHaveText("このワークスペースには AI をつなげません");
  await expect(allowBtn(page)).toBeEnabled();
  expect(m.claude).toEqual([]);
});

test("K1515-UI-024 別のアカウント：signOut 1 回・印が消え、ログインへ", async ({ page }) => {
  const m = await mockApi(page);
  await openReady(page);
  await box(page).getByRole("link", { name: "別のアカウントにする" }).click();
  await expectArrived(page, (u) => u.pathname === "/login" && u.searchParams.get("next") === LOGIN_NEXT);
  await expect.poll(() => m.signOuts).toBe(1);
  expect(await page.evaluate(() => window.localStorage.getItem("kaname.token"))).toBeNull();
  expect(m.decides).toEqual([]);
});

for (const w of [320, 375, 768, 1024, 1440]) {
  test(`K1515-UI-024 幅 ${w}：AI の名前 100 字・長いメールでも横溢れ 0`, async ({ page }) => {
    const m = await mockApi(page, {
      workspaces: [ws(), KS_VIEWER],
      client: { ...CLIENT, name: "あ".repeat(100) },
    });
    m.me.push(ok({ ...ME, member: { ...ME.member, email: `${"very-long-address-".repeat(5)}@engine-base.example` } }));
    await open(page, w);
    await expect(box(page).getByRole("heading", { level: 1 })).toBeVisible();
    // 横の溢れを数で測る（scrollWidth − clientWidth・R-132）
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(
      0,
    );
  });
}

test("K1515-UI-025 S2 の失敗：つなぎました と 戻るが残り、押すと同じ字へ", async ({ page }) => {
  const m = await mockApi(page);
  m.stayClaude = true;
  await openReady(page);
  await allowBtn(page).click();
  await expect(box(page).getByRole("status").filter({ hasText: "Claude をつなぎました" })).toBeVisible();
  await expect.poll(() => m.claude).toEqual([ALLOW_TO]);
  await box(page).getByRole("button", { name: "Claude に戻る", exact: true }).click();
  await expect.poll(() => m.claude).toEqual([ALLOW_TO, ALLOW_TO]);
  await expect.poll(() => m.decides.length).toBe(1);
  await expect(box(page).getByRole("button", { name: "Claude に戻る", exact: true })).toBeVisible();
});
