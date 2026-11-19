// K-361「PC の行に Claude Code の足りない物と直し方を出す」の画面の試験（実 Chrome）。名前の頭の行 ID（K361-UI-…）は 11_tickets/K-361.md の表に 1 対 1 で結ぶ。
//   口（API）とこの PC の中だけの口（127.0.0.1:38617）は網の手前で差し替える（本人の Bridge に届かせない）。
//   一覧の答えの health・health_at は K-360、この PC の口（/install-progress・/ping の device_id）は K-359 の形。
//   待ちは出来事で決める（固定の待ちは使わない）。台が混んでも落ちないよう、見える・移るの待ちは 15 秒まで。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Browser, type BrowserContext, type Page, type Request, type Route } from "@playwright/test";
import { canPairHere, type PairDeviceHints } from "../../features/F3/connect-pc/pair-device";
import type { FidelityPair } from "../../../../scripts/ci/fidelity_compare.mjs";
import { MATCH_WIDTHS, matchMock, type MatchOptions } from "./stage2-match";
// 作り物の秘密の値は apps/web/test/_fake/secrets.ts に置いて import する（.gitleaks.toml が置き場だけを外す・K-328）
import { K361_WEB_TOKEN } from "../../test/_fake/secrets";

const WS = "aaaaaaaa-0000-4000-8000-000000000361";
const ME = "11111111-0000-4000-8000-000000000361";
const THIS = "d0000000-0000-4000-8000-000000000361";
const OTHER = "d1111111-0000-4000-8000-000000000361";
const BODY = 'section[aria-labelledby="connect-pc-title"]';
const NOW = new Date().toISOString();
const OLD = "2026-11-15T00:00:00Z"; // 日本時間で 11/15 09:00
const GOOD = "K361-GOOD-CODE";
const LOGIN_URL = "https://claude.ai/oauth/authorize?code=true&state=K361STATE";
const WAIT = { timeout: 15_000 };
/** スマホ（Bridge を入れられない端末）と PC の UA（代表の決め 2026-11-19：PC をつなぐのは PC だけ） */
const IPHONE_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const MAC_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";
const PAIR_REASON = "つなぐ PC で、この画面を開いてください";

test.use({ timezoneId: "UTC" });

type Check = { name: string; ok: boolean; detail: string; fix?: string | null; code?: string };
const CC = "本人のサブスクの Claude Code がある";
const LG = "Claude Code にログインできている";
const H = {
  install: [
    { name: CC, ok: false, detail: "この PC にありません", fix: "install" },
    { name: LG, ok: false, detail: "先に Claude Code を入れてください", fix: "install" },
  ],
  repair: [
    { name: CC, ok: false, detail: "入ってはいますが、本体が落ちてきていません", fix: "repair", code: "E-CONN-011" },
    { name: LG, ok: false, detail: "先に Claude Code を入れてください", fix: "install" },
  ],
  login: [
    { name: CC, ok: true, detail: "/usr/local/bin/claude", fix: null },
    { name: LG, ok: false, detail: "まだログインしていません", fix: "login", code: "E-CONN-010" },
  ],
  ok: [
    { name: CC, ok: true, detail: "/usr/local/bin/claude", fix: null },
    { name: LG, ok: true, detail: "できています", fix: null },
  ],
} satisfies Record<string, Check[]>;

interface Dev {
  id: string;
  device_label: string;
  state: "live" | "asleep" | "waiting";
  health?: unknown;
  health_at?: string | null;
}
interface Local {
  /** この PC で Bridge が動いているか（false なら 38617 はつながらない） */
  on: boolean;
  /** /ping の device_id（古い Bridge は undefined＝鍵が無い） */
  deviceId?: string | null;
  checks: Check[];
  installs: number;
  logins: number;
  codes: string[];
  cancels: number;
  /** /install-claude の答え（既定は入ったら checks を login にする） */
  installReply: { status: number; body: unknown } | "abort" | null;
  /** /login-claude の答え（既定は入口の URL） */
  loginReply: { status: number; body: unknown } | null;
  /** /install-claude を release() まで止める */
  hold: boolean;
  release: () => void;
  progress: { running: boolean; steps: { text: string; state: string }[] };
}
interface Mock {
  devices: Dev[];
  local: Local;
  /** 口（/api/）に送られた体と URL（ログインのコードが Kaname に行かないことを見る） */
  apiSent: string[];
  /** 接続のコードの口（POST /api/v1/bridge/pairing-codes）を呼んだ回数 */
  pairings: number;
}
const live = (id: string, label: string, health: unknown, at: string | null = NOW): Dev => ({
  id,
  device_label: label,
  state: "live",
  health,
  health_at: at,
});

async function mock(page: Page, devices: Dev[], local: Partial<Local> = {}): Promise<Mock> {
  let waiting: (() => void)[] = [];
  const l: Local = {
    on: true,
    deviceId: THIS,
    checks: H.ok,
    installs: 0,
    logins: 0,
    codes: [],
    cancels: 0,
    installReply: null,
    loginReply: null,
    hold: false,
    release: () => {
      l.hold = false;
      for (const go of waiting) go();
      waiting = [];
    },
    progress: { running: false, steps: [] },
    ...local,
  };
  const m: Mock = { devices, local: l, apiSent: [], pairings: 0 };
  await page.addInitScript((t) => window.localStorage.setItem("kaname.token", t), K361_WEB_TOKEN);
  await page.route(/127\.0\.0\.1:38617/, async (route: Route, req: Request) => {
    if (!l.on) return route.abort("connectionrefused");
    const cors = {
      "access-control-allow-origin": req.headers()["origin"] ?? "*",
      "access-control-allow-headers": "content-type",
      "access-control-allow-methods": "GET,POST,OPTIONS",
    };
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors, body: "" });
    const p = new URL(req.url()).pathname;
    const send = (status: number, body: unknown) =>
      route.fulfill({ status, headers: cors, contentType: "application/json", body: JSON.stringify(body) });
    if (p === "/ping")
      return send(200, {
        app: "kaname-bridge",
        version: "1.5.0",
        device_label: "高本の MacBook",
        connected: true,
        ...(l.deviceId === undefined ? {} : { device_id: l.deviceId }),
      });
    if (p === "/check") return send(200, { checks: l.checks });
    if (p === "/install-progress") return send(200, l.progress);
    if (p === "/install-claude") {
      l.installs += 1;
      if (l.installReply === "abort") return route.abort("connectionrefused");
      l.progress = { running: true, steps: [{ text: "Claude Code を入れています（1〜2 分）", state: "doing" }] };
      if (l.hold) await new Promise<void>((go) => waiting.push(go));
      if (l.installReply) {
        l.progress = { running: false, steps: [{ text: "入れられませんでした", state: "failed" }] };
        return send(l.installReply.status, l.installReply.body);
      }
      l.progress = { running: false, steps: [{ text: "入りました", state: "done" }] };
      l.checks = H.login;
      return send(200, { ok: true, message: "入りました。次に「ログインする」を押してください" });
    }
    if (p === "/login-claude") {
      l.logins += 1;
      if (l.loginReply) return send(l.loginReply.status, l.loginReply.body);
      return send(200, { ok: true, url: LOGIN_URL, message: "ブラウザで承認してください" });
    }
    if (p === "/login-cancel") {
      l.cancels += 1;
      return send(200, { ok: true });
    }
    if (p === "/login-code") {
      const code = String((JSON.parse(req.postData() ?? "{}") as { code?: string }).code ?? "");
      l.codes.push(code);
      if (code === GOOD) {
        l.checks = H.ok;
        return send(200, { ok: true, message: "ログインできました。これで仕事を渡せます" });
      }
      return send(409, { ok: false, message: "ログインできませんでした（OAuth error）。コードを貼り直してください" });
    }
    return send(404, { error: "not_found" });
  });
  await page.route(/\/api\/(v1|auth-ext|auth)\//, async (route: Route, req: Request) => {
    m.apiSent.push(`${req.url()} ${req.postData() ?? ""}`);
    const p = new URL(req.url()).pathname;
    const ok = (data: unknown, meta: Record<string, unknown> = {}) => ({ status: 200, body: { data, meta } });
    let r: { status: number; body: unknown } = { status: 404, body: { error: "not_found", code: "NOT_FOUND" } };
    if (p === "/api/auth-ext/me")
      r = ok({ member_id: ME, tenant_id: WS, display_name: "高本", role_id: "owner", scope_id: null });
    else if (p === "/api/v1/scopes") r = ok([], { limit: 200, writable: [] });
    else if (p === "/api/v1/approvals/queue") r = ok([], { limit: 20, counts: { total: 0 }, cursor: null });
    else if (p === "/api/v1/bridge/pairing-codes" && req.method() === "POST") {
      m.pairings += 1;
      r = {
        status: 201,
        body: { data: { code: "K361PC", expires_at: new Date(Date.now() + 600_000).toISOString() }, meta: {} },
      };
    } else if (p === "/api/v1/bridge/devices")
      r = ok(
        m.devices.map((d) => ({
          last_seen_at: d.state === "waiting" ? null : (d.health_at ?? NOW),
          connected_at: OLD,
          version: "1.5.0",
          revoke_reason: null,
          ...d,
        })),
      );
    await route.fulfill({ status: r.status, contentType: "application/json", body: JSON.stringify(r.body) });
  });
  return m;
}
async function open(page: Page, width = 1440) {
  await page.setViewportSize({ width, height: 1000 });
  const res = await page.goto("/setup/bridge");
  expect(res?.status()).toBe(200);
  await expect(page.locator(`${BODY} .k-pc-list`)).toBeVisible(WAIT);
}
/** PC の行（li.k-pc-row に data-device＝一覧の id） */
const row = (page: Page, id: string) => page.locator(`${BODY} .k-pc-row[data-device="${id}"]`);
const fix = (page: Page, id: string) => row(page, id).locator('[data-part="claude-fix"]');

test.describe("K-361 PC の行の Claude Code", () => {
  test("K361-UI-001 この PC（/ping の device_id＝行の id）が install：行の中に見出し「Claude Code が入っていません」と「Claude Code を入れる」だけ（ログインは出さない）", async ({
    page,
  }) => {
    await mock(page, [live(THIS, "高本の MacBook", H.install)], { checks: H.install });
    await open(page);
    const f = fix(page, THIS);
    await expect(f).toBeVisible(WAIT);
    await expect(f).toHaveAttribute("data-fix", "install");
    await expect(f.getByText("Claude Code が入っていません")).toBeVisible();
    await expect(f.getByText("自分のAIもAI社員も、あなたのサブスクの Claude Code で動きます。")).toBeVisible();
    await expect(f.locator("[data-install-claude]")).toHaveText("Claude Code を入れる");
    await expect(f.locator("[data-login-claude]")).toHaveCount(0);
    await expect(page.locator(`${BODY} [data-part="claude-fix"]`)).toHaveCount(1);
  });

  test("K361-UI-002 「入れる」を 2 回押しても入れる口は 1 回。途中の行が出て、入ったら「ログインする」に変わる", async ({
    page,
  }) => {
    const m = await mock(page, [live(THIS, "高本の MacBook", H.install)], { checks: H.install, hold: true });
    await open(page);
    const btn = fix(page, THIS).locator("[data-install-claude]");
    await btn.dblclick();
    await expect(fix(page, THIS).getByRole("status")).toContainText("Claude Code を入れています（1〜2 分）", WAIT);
    await expect(btn).toBeDisabled();
    m.local.release();
    await expect(fix(page, THIS)).toHaveAttribute("data-fix", "login", WAIT);
    await expect(fix(page, THIS).locator("[data-login-claude]")).toHaveText("ログインする");
    await expect(fix(page, THIS).locator("[data-install-claude]")).toHaveCount(0);
    expect(m.local.installs).toBe(1);
  });

  test("K361-UI-003 この PC が repair：見出しは E-CONN-011 の文、ボタンは「Claude Code を取り直す」", async ({
    page,
  }) => {
    await mock(page, [live(THIS, "高本の MacBook", H.repair)], { checks: H.repair });
    await open(page);
    const f = fix(page, THIS);
    await expect(f).toHaveAttribute("data-fix", "repair", WAIT);
    await expect(
      f.getByText("Claude Code は入っていますが、本体が落ちてきていないので動きません。下のボタンで取り直せば直ります"),
    ).toBeVisible();
    await expect(f.locator("[data-install-claude]")).toHaveText("Claude Code を取り直す");
  });

  test("K361-UI-004 入れられなかった（Bridge が 409）：Bridge の文を赤で出し、ボタンはもう一度押せる", async ({
    page,
  }) => {
    const m = await mock(page, [live(THIS, "高本の MacBook", H.install)], {
      checks: H.install,
      installReply: { status: 409, body: { ok: false, message: "入れられませんでした（npm ERR! code EACCES）" } },
    });
    await open(page);
    const f = fix(page, THIS);
    await f.locator("[data-install-claude]").click();
    await expect(f.getByRole("alert")).toHaveText("入れられませんでした（npm ERR! code EACCES）", WAIT);
    await expect(f.locator("[data-install-claude]")).toBeEnabled();
    await expect(f).toHaveAttribute("data-fix", "install");
    expect(m.local.installs).toBe(1);
  });

  test("K361-UI-005 この PC が login：「ログインする」を押すと入口のリンク（https・新しいタブ）とコードの欄。空・空白だけでは「決定」を押せない", async ({
    page,
  }) => {
    const m = await mock(page, [live(THIS, "高本の MacBook", H.login)], { checks: H.login });
    await open(page);
    const f = fix(page, THIS);
    await expect(f.locator("[data-install-claude]")).toHaveCount(0, WAIT);
    await f.locator("[data-login-claude]").click();
    const step = f.locator("[data-login-step]");
    await expect(step).toBeVisible(WAIT);
    const link = step.getByRole("link", { name: "この入口" });
    await expect(link).toHaveAttribute("href", LOGIN_URL);
    await expect(link).toHaveAttribute("target", "_blank");
    await expect(link).toHaveAttribute("rel", /noopener/);
    const field = step.getByLabel("ブラウザに出たコード");
    const ok = step.getByRole("button", { name: "決定" });
    await expect(ok).toBeDisabled();
    await field.fill("   ");
    await expect(ok).toBeDisabled();
    expect(m.local.logins).toBe(1);
    expect(m.local.codes).toEqual([]);
  });

  test("K361-UI-006 正しいコード（前後に空白）を 2 回押し：Bridge に 1 回だけ切って渡し、「ログインできました」が出て区画が消える", async ({
    page,
  }) => {
    const m = await mock(page, [live(THIS, "高本の MacBook", H.login)], { checks: H.login });
    await open(page);
    const f = fix(page, THIS);
    await f.locator("[data-login-claude]").click();
    const step = f.locator("[data-login-step]");
    await step.getByLabel("ブラウザに出たコード").fill(`  ${GOOD} \n`);
    await step.getByRole("button", { name: "決定" }).dblclick();
    await expect(
      row(page, THIS).getByRole("status").filter({ hasText: "ログインできました。これで仕事を渡せます" }),
    ).toBeVisible(WAIT);
    await expect(fix(page, THIS)).toHaveCount(0, WAIT);
    expect(m.local.codes).toEqual([GOOD]);
  });

  test("K361-UI-007 違うコード：Bridge の文を赤で出し、区画とコードの欄は残る", async ({ page }) => {
    const m = await mock(page, [live(THIS, "高本の MacBook", H.login)], { checks: H.login });
    await open(page);
    const f = fix(page, THIS);
    await f.locator("[data-login-claude]").click();
    const field = f.locator("[data-login-step]").getByLabel("ブラウザに出たコード");
    await field.fill("K361-WRONG");
    await f.locator("[data-login-step]").getByRole("button", { name: "決定" }).click();
    await expect(f.getByRole("alert")).toHaveText(
      "ログインできませんでした（OAuth error）。コードを貼り直してください",
      WAIT,
    );
    await expect(f).toHaveAttribute("data-fix", "login");
    await expect(field).toBeVisible();
    expect(m.local.codes).toEqual(["K361-WRONG"]);
  });

  test("K361-UI-008 ログインの途中で読み込み直す：入口とコードの欄を出し直し、ログインを止めない（/login-cancel を送らない）", async ({
    page,
  }) => {
    const m = await mock(page, [live(THIS, "高本の MacBook", H.login)], { checks: H.login });
    await open(page);
    await fix(page, THIS).locator("[data-login-claude]").click();
    await expect(fix(page, THIS).locator("[data-login-step]")).toBeVisible(WAIT);
    await page.reload();
    await expect(page.locator(`${BODY} .k-pc-list`)).toBeVisible(WAIT);
    const step = fix(page, THIS).locator("[data-login-step]");
    await expect(step).toBeVisible(WAIT);
    await expect(step.getByRole("link", { name: "この入口" })).toHaveAttribute("href", LOGIN_URL);
    await expect(step.getByLabel("ブラウザに出たコード")).toBeVisible();
    expect(m.local.cancels).toBe(0);
    expect(m.local.logins).toBe(1);
  });

  test("K361-UI-009 入っていてログイン済み（2 行とも ok）・自己診断がまだ無い・知らない直し方・並びでない：どの行にも区画が出ない", async ({
    page,
  }) => {
    await mock(
      page,
      [
        live(THIS, "高本の MacBook", H.ok),
        live(OTHER, "事務所の Windows", [], null),
        live("d2222222-0000-4000-8000-000000000361", "家の Mac", [
          { name: LG, ok: false, detail: "x", fix: "explode" },
        ]),
        live("d3333333-0000-4000-8000-000000000361", "古い Mac", "壊れた"),
      ],
      { checks: H.ok },
    );
    await open(page);
    await expect(page.locator(`${BODY} .k-pc-row`)).toHaveCount(4, WAIT);
    await expect(page.locator(`${BODY} [data-part="claude-fix"]`)).toHaveCount(0);
  });

  test("K361-UI-010 ほかの PC の行（/ping の device_id と違う）が install：理由と「Bridge が入っている PC でこの画面を開いてください」だけ。押せるボタンは無い", async ({
    page,
  }) => {
    await mock(page, [live(THIS, "高本の MacBook", H.ok), live(OTHER, "事務所の Windows", H.install)], {
      checks: H.ok,
    });
    await open(page);
    const f = fix(page, OTHER);
    await expect(f).toBeVisible(WAIT);
    await expect(f.getByText("Claude Code が入っていません")).toBeVisible();
    await expect(f.getByText("Bridge が入っている PC でこの画面を開いてください")).toBeVisible();
    await expect(f.locator("button")).toHaveCount(0);
    await expect(fix(page, THIS)).toHaveCount(0);
  });

  test("K361-UI-011 この PC に Bridge が無い（スマホ・別の端末）で login の行：題はボタンを言わない文（E-CONN-017）、理由と開く場所だけ。押せるボタンは無い", async ({
    page,
  }) => {
    await mock(page, [live(THIS, "高本の MacBook", H.login)], { on: false });
    await open(page);
    const f = fix(page, THIS);
    await expect(f).toHaveAttribute("data-fix", "login", WAIT);
    // 題は目録 E-CONN-017 の文（07_qa/test-specs/errors.json）。E-CONN-016 の「下の『ログインする』を押して…」は、ボタンの無い行では出さない
    await expect(f.locator(".k-pc-part-title")).toHaveText("この PC の Claude Code にログインできていません");
    await expect(f).not.toContainText("ログインする");
    await expect(f.getByText("Bridge が入っている PC でこの画面を開いてください")).toBeVisible();
    await expect(f.locator("button")).toHaveCount(0);
  });

  test("K361-UI-012 眠っている PC の古い報告（install）：「11/15 09:00 の報告」と添え、押せるボタンは無い", async ({
    page,
  }) => {
    await mock(page, [{ ...live(OTHER, "事務所の Windows", H.install, OLD), state: "asleep" }], { on: false });
    await open(page);
    const f = fix(page, OTHER);
    await expect(f).toContainText("11/15 09:00 の報告", WAIT);
    await expect(f.locator("button")).toHaveCount(0);
  });

  test("K361-UI-013 PC が 2 台（この PC は install・ほかはできる）：区画はこの PC の行の下にだけ", async ({ page }) => {
    await mock(page, [live(THIS, "高本の MacBook", H.install), live(OTHER, "事務所の Windows", H.ok)], {
      checks: H.install,
    });
    await open(page);
    await expect(fix(page, THIS)).toBeVisible(WAIT);
    await expect(fix(page, OTHER)).toHaveCount(0);
    await expect(page.locator(`${BODY} [data-part="claude-fix"]`)).toHaveCount(1);
  });

  test("K361-UI-014 古い Bridge（/ping に device_id が無い）の PC で開く：どの行が自分か分からないので、押せるボタンは出さず、開く場所の文を出す", async ({
    page,
  }) => {
    await mock(page, [live(THIS, "高本の MacBook", H.install)], { checks: H.install, deviceId: undefined });
    await open(page);
    const f = fix(page, THIS);
    await expect(f).toBeVisible(WAIT);
    await expect(f.locator("button")).toHaveCount(0);
    await expect(f.getByText("Bridge が入っている PC でこの画面を開いてください")).toBeVisible();
  });

  test("K361-UI-015 守り：ログインのコードと入口の URL は Kaname の口に送らない（この PC の口にだけ）", async ({
    page,
  }) => {
    const m = await mock(page, [live(THIS, "高本の MacBook", H.login)], { checks: H.login });
    await open(page);
    await fix(page, THIS).locator("[data-login-claude]").click();
    const step = fix(page, THIS).locator("[data-login-step]");
    await step.getByLabel("ブラウザに出たコード").fill(GOOD);
    await step.getByRole("button", { name: "決定" }).click();
    await expect(fix(page, THIS)).toHaveCount(0, WAIT);
    expect(m.local.codes).toEqual([GOOD]);
    const sent = m.apiSent.join("\n");
    expect(sent).not.toContain(GOOD);
    expect(sent).not.toContain("K361STATE");
  });

  test("K361-UI-016 入口：ログインの途中を 375・768・1024・1440 の幅で開く：どの幅でも横に溢れない（scrollWidth − clientWidth が 0）", async ({
    page,
  }) => {
    await mock(page, [live(THIS, "高本の MacBook", H.login), live(OTHER, "事務所の Windows", H.install)], {
      checks: H.login,
    });
    await open(page);
    await fix(page, THIS).locator("[data-login-claude]").click();
    await expect(fix(page, THIS).locator("[data-login-step]")).toBeVisible(WAIT);
    for (const width of [375, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 1000 });
      await expect(fix(page, THIS).locator("[data-login-step]")).toBeVisible();
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), {
          message: `幅 ${width}`,
          ...WAIT,
        })
        .toBe(0);
    }
  });

  test("K361-UI-017 失敗：押したときにこの PC の Bridge が答えない：赤で「この PC の Bridge に届きませんでした…」。ボタンはもう一度押せる", async ({
    page,
  }) => {
    await mock(page, [live(THIS, "高本の MacBook", H.install)], { checks: H.install, installReply: "abort" });
    await open(page);
    const f = fix(page, THIS);
    await f.locator("[data-install-claude]").click();
    await expect(f.getByRole("alert")).toHaveText(
      "この PC の Bridge に届きませんでした。Bridge が開いているか確かめてから、もう一度押してください",
      WAIT,
    );
    await expect(f.locator("[data-install-claude]")).toBeEnabled();
  });

  test("K361-UI-018 Bridge の窓の中（UA に KanameBridge）：同じ区画とボタンが出て、入れる口を呼べる", async ({
    browser,
  }) => {
    const ctx: BrowserContext = await (browser as Browser).newContext({
      userAgent: "Mozilla/5.0 (Macintosh) AppleWebKit/537.36 Chrome/130 Safari/537.36 KanameBridge/1.5.0",
      timezoneId: "UTC",
    });
    try {
      const page = await ctx.newPage();
      const m = await mock(page, [live(THIS, "高本の MacBook", H.install)], { checks: H.install });
      await open(page);
      await fix(page, THIS).locator("[data-install-claude]").click();
      await expect(fix(page, THIS)).toHaveAttribute("data-fix", "login", WAIT);
      expect(m.local.installs).toBe(1);
    } finally {
      await ctx.close();
    }
  });

  test("K361-UI-019 この PC の行は、この PC の口の新しい自己診断を先に使う（一覧の報告が login でも、この PC が install ならボタンは「入れる」）", async ({
    page,
  }) => {
    await mock(page, [live(THIS, "高本の MacBook", H.login)], { checks: H.install });
    await open(page);
    await expect(fix(page, THIS)).toHaveAttribute("data-fix", "install", WAIT);
    await expect(fix(page, THIS).locator("[data-install-claude]")).toBeVisible();
    await expect(fix(page, THIS).locator("[data-login-claude]")).toHaveCount(0);
  });

  test("K361-UI-020 手順 2 の失敗：ログインを始める口が 409：Bridge の文を赤で出し、入口とコードの欄は出さず、「ログインする」はまた押せる", async ({
    page,
  }) => {
    const m = await mock(page, [live(THIS, "高本の MacBook", H.login)], {
      checks: H.login,
      loginReply: {
        status: 409,
        body: { ok: false, message: "ログインの入口を開けませんでした。もう一度お試しください" },
      },
    });
    await open(page);
    const f = fix(page, THIS);
    await f.locator("[data-login-claude]").click();
    await expect(f.getByRole("alert")).toHaveText("ログインの入口を開けませんでした。もう一度お試しください", WAIT);
    await expect(f.locator("[data-login-step]")).toHaveCount(0);
    await expect(f.locator("[data-login-claude]")).toBeEnabled();
    expect(m.local.logins).toBe(1);
  });
  test("K361-UI-022 守り：スマホ（iPhone の UA・この端末に Bridge は無い）で開く（PC 0 台）：「＋ PC をつなぐ」は見えて押せず、すぐ下に理由の 1 行。押しても接続のコードの口を呼ばず、つなぐ小窓も開かない", async ({
    browser,
  }) => {
    const ctx: BrowserContext = await (browser as Browser).newContext({
      userAgent: IPHONE_UA,
      hasTouch: true,
      timezoneId: "UTC",
    });
    try {
      const page = await ctx.newPage();
      const m = await mock(page, [], { on: false });
      await page.setViewportSize({ width: 375, height: 812 });
      expect((await page.goto("/setup/bridge"))?.status()).toBe(200);
      const add = page.locator(`${BODY} [data-act="add-pc"]`);
      await expect(add).toHaveText("＋ PC をつなぐ", WAIT);
      await expect(add).toBeDisabled();
      await expect(add).toHaveAttribute("aria-describedby", "pc-add-reason");
      await expect(page.locator(`${BODY} #pc-add-reason`)).toHaveText(PAIR_REASON);
      await add.click({ force: true });
      await expect(page.locator(`${BODY} .k-pc-empty`)).toBeVisible(WAIT);
      await expect(page.getByRole("dialog")).toHaveCount(0);
      expect(m.pairings).toBe(0);
    } finally {
      await ctx.close();
    }
  });

  test("K361-UI-023 入力：Bridge を入れられる端末かの見分け（canPairHere）は画面の幅でなく OS で決める。スマホ・タブレット（iPhone・Android・Mac を名乗る iPad・userAgentData の mobile／platform）は false、Mac・Windows・Bridge の窓は true", () => {
    const cases: [string, PairDeviceHints, boolean][] = [
      ["iPhone", { userAgent: IPHONE_UA }, false],
      [
        "Android のスマホ",
        { userAgent: "Mozilla/5.0 (Linux; Android 15; Pixel 9) Chrome/130.0 Mobile Safari/537.36" },
        false,
      ],
      [
        "Android のタブレット",
        { userAgent: "Mozilla/5.0 (Linux; Android 15; SM-X910) Chrome/130.0 Safari/537.36" },
        false,
      ],
      [
        "Mac を名乗る iPad（触れる点 5）",
        {
          userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/18.0 Safari/605.1.15",
          maxTouchPoints: 5,
        },
        false,
      ],
      ["userAgentData の mobile が true", { userAgent: MAC_UA, mobile: true }, false],
      [
        "userAgentData の platform が Android",
        { userAgent: "Mozilla/5.0 (X11; Linux x86_64)", mobile: false, platform: "Android" },
        false,
      ],
      ["Mac の Chrome（触れる点 0）", { userAgent: MAC_UA, mobile: false, platform: "macOS", maxTouchPoints: 0 }, true],
      [
        "Windows の触れる PC（触れる点 10）",
        {
          userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0 Safari/537.36",
          mobile: false,
          platform: "Windows",
          maxTouchPoints: 10,
        },
        true,
      ],
      ["Bridge の窓", { userAgent: `${MAC_UA} KanameBridge/1.5.0` }, true],
    ];
    const bad = cases.filter(([, h, want]) => canPairHere(h) !== want).map(([name, , want]) => `${name}：正は ${want}`);
    expect(bad, bad.join("\n")).toEqual([]);
  });

  test("K361-UI-024 PC（Mac の UA）で開く（つながっている PC が 1 台・この PC に Bridge は無い）：「＋ PC をつなぐ」は今のまま押せて理由の行は出ない。押すと接続のコードの口を 1 回呼び、つなぐ小窓が開く", async ({
    browser,
  }) => {
    const ctx: BrowserContext = await (browser as Browser).newContext({ userAgent: MAC_UA, timezoneId: "UTC" });
    try {
      const page = await ctx.newPage();
      const m = await mock(page, [live(OTHER, "事務所の Mac mini", H.ok)], { on: false });
      await open(page);
      const add = page.locator(`${BODY} [data-act="add-pc"]`);
      await expect(add).toBeEnabled(WAIT);
      await expect(page.locator(`${BODY} [data-pair-reason]`)).toHaveCount(0);
      await add.click();
      await expect(page.getByRole("dialog")).toBeVisible(WAIT);
      await expect.poll(() => m.pairings, WAIT).toBe(1);
    } finally {
      await ctx.close();
    }
  });
});

// ---------------------------------------------------------------- モックとの突き合わせ（共通の道具 matchMock・置き場は /dev/mock/f3-pc・K-369 が本線に入れる）
//   正の絵：/dev/mock/f3-pc の pc-claude-* の 9 つ（代表の OK 2026-11-19・会話で・PC の行の下絵と A の 1〜8 は勧めの形のまま）。
//   比べるのは Claude Code の区画（箱・題・説明・開く場所・ボタン・ログインの入口とコードの欄・行の中の知らせ）だけ。
//   行の字（名前・つないだ日・版）は一覧の値で変わるので比べず、縦の位置（y）も比べない（行の上の見出しの行の形は K-369・K-363 の物）

const MATCH_BOX = ["width", "height", "x", "background-color", "border-top-color", "border-top-left-radius"];
const MATCH_TXT = ["x", "font-size", "font-weight", "color", "line-height", "texts"];
const MATCH_CTRL = ["width", "height", "x", "font-size", "color", "background-color", "opacity", "texts"];
const FIX = '[data-part="claude-fix"]';
const pairOf = (name: string, sel: string, props: string[]): FidelityPair => ({
  name,
  role: name,
  canvas: sel,
  app: sel,
  props,
});
const MATCH_PAIRS: FidelityPair[] = [
  pairOf("fix", FIX, MATCH_BOX),
  pairOf("fix-title", `${FIX} .k-pc-part-title`, MATCH_TXT),
  pairOf("fix-text", `${FIX} .k-pc-part-text`, MATCH_TXT),
  pairOf("fix-meta", `${FIX} .k-pc-part-meta`, MATCH_TXT),
  pairOf("fix-btn", `${FIX} .k-pc-part-acts button`, MATCH_CTRL),
  pairOf("login-step", "[data-login-step]", ["width", "height", "x", "texts"]),
  pairOf("login-link", "[data-login-step] a", ["x", "font-size", "color", "texts"]),
  pairOf("login-input", "[data-login-step] input", ["width", "height", "x", "font-size", "border-top-color"]),
  pairOf("login-btn", "[data-login-step] button", MATCH_CTRL),
  pairOf("note", ".k-pc-row .k-pc-part-note", ["width", "background-color", ...MATCH_TXT]),
];

const CODE_FIELD = "ブラウザに出たコード";
const toLogin = async (p: Page) => {
  await fix(p, THIS).locator("[data-login-claude]").click();
  await expect(fix(p, THIS).locator("[data-login-step]")).toBeVisible(WAIT);
};
const sendCode = async (p: Page, code: string) => {
  await toLogin(p);
  const step = fix(p, THIS).locator("[data-login-step]");
  await step.getByLabel(CODE_FIELD).fill(code);
  await step.getByRole("button", { name: "決定" }).click();
};
interface MatchDrive {
  devs: () => Dev[];
  local: Partial<Local>;
  act: (p: Page) => Promise<void>;
}
const MATCH_DRIVE: Record<string, MatchDrive> = {
  "pc-claude-missing": {
    devs: () => [live(THIS, "高本の MacBook", H.install)],
    local: { checks: H.install },
    act: (p) => expect(fix(p, THIS).locator("[data-install-claude]")).toBeEnabled(WAIT),
  },
  "pc-claude-installing": {
    devs: () => [live(THIS, "高本の MacBook", H.install)],
    local: { checks: H.install, hold: true },
    act: async (p) => {
      await fix(p, THIS).locator("[data-install-claude]").click();
      await expect(fix(p, THIS).getByRole("status")).toHaveText("Claude Code を入れています（1〜2 分）", WAIT);
    },
  },
  "pc-claude-install-error": {
    devs: () => [live(THIS, "高本の MacBook", H.install)],
    local: { checks: H.install, installReply: "abort" },
    act: async (p) => {
      await fix(p, THIS).locator("[data-install-claude]").click();
      await expect(fix(p, THIS).getByRole("alert")).toBeVisible(WAIT);
      await expect(fix(p, THIS).locator("[data-install-claude]")).toBeEnabled(WAIT);
    },
  },
  "pc-claude-broken": {
    devs: () => [live(THIS, "高本の MacBook", H.repair)],
    local: { checks: H.repair },
    act: (p) => expect(fix(p, THIS).locator("[data-install-claude]")).toBeEnabled(WAIT),
  },
  "pc-claude-login": {
    devs: () => [live(THIS, "高本の MacBook", H.login)],
    local: { checks: H.login },
    act: (p) => expect(fix(p, THIS).locator("[data-login-claude]")).toBeEnabled(WAIT),
  },
  "pc-claude-code": {
    devs: () => [live(THIS, "高本の MacBook", H.login)],
    local: { checks: H.login },
    act: toLogin,
  },
  "pc-claude-code-error": {
    devs: () => [live(THIS, "高本の MacBook", H.login)],
    local: { checks: H.login },
    act: async (p) => {
      await sendCode(p, "K361-BAD-CODE");
      await expect(fix(p, THIS).getByRole("alert")).toBeVisible(WAIT);
    },
  },
  "pc-claude-done": {
    devs: () => [live(THIS, "高本の MacBook", H.login)],
    local: { checks: H.login },
    act: async (p) => {
      await sendCode(p, GOOD);
      await expect(row(p, THIS).getByRole("status")).toHaveText("ログインできました。これで仕事を渡せます", WAIT);
      await expect(fix(p, THIS)).toHaveCount(0, WAIT);
    },
  },
  "pc-claude-other-device": {
    devs: () => [live(THIS, "高本の MacBook", H.ok), live(OTHER, "事務所の Mac mini", H.install)],
    local: { checks: H.ok },
    act: (p) => expect(fix(p, OTHER)).toBeVisible(WAIT),
  },
};
for (const [id, c] of Object.entries(MATCH_DRIVE)) {
  for (const w of MATCH_WIDTHS) {
    test(`K361-UI-021 ${id} 幅 ${w}：Claude Code の区画（箱・題・説明・開く場所・ボタン・ログインの入口とコードの欄・行の中の知らせ）の値がモック /dev/mock/f3-pc/${id} と同じ（共通の道具 matchMock）`, async ({
      browser,
    }) => {
      const opts = { pairs: MATCH_PAIRS, base: "/dev/mock/f3-pc", blur: true } as MatchOptions & { base: string };
      const { rows, bad } = await matchMock(
        browser,
        id,
        w,
        async (page) => {
          await mock(page, c.devs(), c.local);
          await open(page, w);
          await c.act(page);
          await page.evaluate(() => window.scrollTo(0, 0));
        },
        opts,
      );
      const parts = new Set(rows.map((r) => r.part));
      expect(parts.has("fix") || parts.has("note"), "Claude Code の区画か行の中の知らせで比べた").toBe(true);
      expect(bad).toEqual([]);
    });
  }
}
