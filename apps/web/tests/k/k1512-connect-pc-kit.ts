// K-1512 の画面の試験の道具（作り物の Kaname の口・この PC の口 127.0.0.1:38617・端末の UA・覚えた物・よく使う場所）。
//   k1512-connect-pc-v105.spec.ts・k1512-connect-pc-v105-look.spec.ts と k1512-connect-pc-drive.ts が使う。テストはチケットを切る人が書き、実装する人は変えない（D-128.125）
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, type Page, type Request, type Route } from "@playwright/test";
// 作り物の秘密の値は apps/web/test/_fake/secrets.ts に置いて import する（.gitleaks.toml が置き場だけを外す・K-328）
import { K1512_WEB_TOKEN } from "../../test/_fake/secrets";

export const HERE = dirname(fileURLToPath(import.meta.url));
export const ROOT = join(HERE, "../../../..");
export const BODY = 'section[aria-labelledby="connect-pc-title"]';
export const MAC = "高本の MacBook";
export const MINI = "事務所の Mac mini";
export const D1 = "11111111-0000-4000-8000-000000001512";
export const D2 = "22222222-0000-4000-8000-000000001512";
export const D3 = "33333333-0000-4000-8000-000000001512";
export const CODE = "K7Q2MX";
export const WAIT = { timeout: 15_000 };

export const MAC_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36";
export const WIN_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36";
export const LINUX_UA =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36";
export const IPHONE_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
export const BRIDGE_WIN_UA = `${MAC_UA} KanameBridge/1.0.5`;

/** 時刻（日本時間はこの 9 時間後） */
export const T = {
  v1: "2026-12-06T05:02:00Z", // 14:02
  v2: "2026-12-06T04:58:00Z", // 13:58
  v3: "2026-12-06T05:18:00Z", // 14:18
  seen: "2026-12-06T05:20:00Z", // 14:20
  asked: "2026-12-06T05:19:00Z",
  joined: "2026-11-02T01:00:00Z", // 11/02
};
export const TAKEN_MAC = "受け取りました。ダウンロードの中の Kaname Bridge を開き、アプリケーションに入れてください";
export const TAKEN_WIN = "受け取りました。ダウンロードの中の Kaname-Bridge-Setup を開いてください";
export const APP_CHECKING = "この PC の Bridge とつなぎました。使えるかを確かめています…";
export const LOST_BODY = "14:20 から返事がありません。PC が眠ったか、Bridge が閉じたかもしれません。";

/** 文は正本（07_qa/test-specs/errors.json・この版で足す番号は errors.d/K-1510.json）から引く */
export type ErrRow = { id: string; message: string };
export const readErrors = (rel: string): ErrRow[] => {
  const raw = JSON.parse(readFileSync(join(ROOT, rel), "utf8")) as { errors?: ErrRow[] } | ErrRow[];
  return Array.isArray(raw) ? raw : (raw.errors ?? []);
};
// errors.d/K-1510.json は依存の K-1510 が足す（無ければ msg が「目録に無い」の字を返し、その行が落ちる）
export const ERRORS = [
  ...readErrors("07_qa/test-specs/errors.json"),
  ...(existsSync(join(ROOT, "07_qa/test-specs/errors.d/K-1510.json"))
    ? readErrors("07_qa/test-specs/errors.d/K-1510.json")
    : []),
];
export const msg = (id: string): string => ERRORS.find((e) => e.id === id)?.message ?? `(${id} が errors.json に無い)`;

export type Check = { name: string; ok: boolean; detail: string; fix?: string | null; code?: string };
export const LOGIN_NG: Check = {
  name: "Claude Code にログインしている",
  ok: false,
  detail: "ログインしていません",
  fix: "login",
  code: "E-CONN-010",
};
export type Usable = "waiting" | "checking" | "ready" | "failed" | "lost" | "old";
export interface Probe {
  state: "checking" | "ready" | "failed";
  asked_at: string;
  done_at: string | null;
  code: string | null;
  detail: string | null;
}
export interface Dev {
  id: string;
  device_label: string;
  state: "live" | "asleep" | "waiting";
  last_seen_at: string | null;
  connected_at: string;
  version: string | null;
  health: Check[];
  health_at: string | null;
  revoke_reason: null;
  usable?: Usable;
  verified_at?: string | null;
  protocol?: number | null;
  probe?: Probe | null;
}
export const dev = (id: string, label: string, o: Partial<Dev> = {}): Dev => ({
  id,
  device_label: label,
  state: "live",
  last_seen_at: T.seen,
  connected_at: T.joined,
  version: "1.0.5",
  health: [],
  health_at: null,
  revoke_reason: null,
  usable: "ready",
  verified_at: T.v1,
  protocol: 6,
  probe: { state: "ready", asked_at: T.asked, done_at: T.v1, code: null, detail: null },
  ...o,
});
export const checking = (o: Partial<Dev> = {}): Partial<Dev> => ({
  usable: "checking",
  probe: { state: "checking", asked_at: T.asked, done_at: null, code: null, detail: null },
  ...o,
});
export const failed = (code = "E-CONN-021", o: Partial<Dev> = {}): Partial<Dev> => ({
  usable: "failed",
  verified_at: null,
  probe: { state: "failed", asked_at: T.asked, done_at: T.seen, code, detail: null },
  ...o,
});
export const lost = (o: Partial<Dev> = {}): Partial<Dev> => ({
  usable: "lost",
  state: "asleep",
  verified_at: T.v3,
  ...o,
});
export const mac = (o: Partial<Dev> = {}) => dev(D1, MAC, o);
export const mini = (o: Partial<Dev> = {}) => dev(D2, MINI, { verified_at: T.v2, ...o });

export type Res = { status: number; body: unknown };
export interface Gate {
  wait: Promise<void>;
  open: () => void;
}
export const gate = (): Gate => {
  let open = () => undefined as void;
  const wait = new Promise<void>((r) => (open = r));
  return { wait, open };
};
export interface Mock {
  devices: Dev[];
  reads: number;
  listStatus: number;
  listHold: Gate | null;
  codes: number;
  /** 接続コードの口の答えの番号（201 のほかは E-PAGE-007 の失敗を返す） */
  codeStatus: number;
  downloads: { os: string; search: string }[];
  download: { status: number; code: string } | null;
  latest: Res | null;
  latestQueries: string[];
  probes: { id: string; body: unknown }[];
  probe: Res | null;
  probeHold: Gate | null;
  devCalls: number;
  local: {
    ping: Record<string, unknown> | null;
    pairs: Record<string, unknown>[];
    pair: (b: Record<string, unknown>) => Res;
    updates: Record<string, unknown>[];
    update: (b: Record<string, unknown>) => Res;
    progress: unknown;
  };
}
export const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "content-type",
  "access-control-allow-methods": "GET, POST, OPTIONS",
};
export const ping = (o: Record<string, unknown> = {}) => ({
  app: "kaname-bridge",
  version: "1.0.5",
  device_label: MAC,
  connected: false,
  device_id: null,
  channel: "prod",
  api_base: "https://api.kaname.example",
  port: 38617,
  verify: null,
  verify_reason: null,
  ...o,
});
export const release = (compare: string, version = "1.0.5"): Res => ({
  status: 200,
  body: { data: { released: true, version, compare } },
});

export async function setUa(page: Page, ua: string, touch = 0) {
  await page.addInitScript(
    ([u, t]) => {
      Object.defineProperty(navigator, "userAgent", { get: () => u });
      Object.defineProperty(navigator, "maxTouchPoints", { get: () => t });
      Object.defineProperty(navigator, "userAgentData", { get: () => undefined });
    },
    [ua, touch] as const,
  );
}
export async function remember(page: Page, o: { seen?: boolean; device?: string }) {
  await page.addInitScript((x) => {
    if (x.seen) window.localStorage.setItem("kaname.bridge.seen", "1");
    if (x.device) window.localStorage.setItem("kaname.bridge.device", x.device);
  }, o);
}

export async function mockApi(page: Page, devices: Dev[] = []): Promise<Mock> {
  const m: Mock = {
    devices: structuredClone(devices),
    reads: 0,
    listStatus: 200,
    listHold: null,
    codes: 0,
    codeStatus: 201,
    downloads: [],
    download: null,
    latest: null,
    latestQueries: [],
    probes: [],
    probe: null,
    probeHold: null,
    devCalls: 0,
    local: {
      ping: null,
      pairs: [],
      pair: () => ({ status: 201, body: { ok: true } }),
      updates: [],
      update: () => ({ status: 202, body: { state: "updating", version: "1.0.5" } }),
      progress: { running: false, version: null, steps: [], message: null },
    },
  };
  await page.addInitScript((t) => window.localStorage.setItem("kaname.token", t), K1512_WEB_TOKEN);
  await page.route(/127\.0\.0\.1:38618/, (route) => {
    m.devCalls += 1;
    return route.abort("connectionrefused");
  });
  await page.route(/127\.0\.0\.1:38617/, async (route: Route, req: Request) => {
    const p = new URL(req.url()).pathname;
    const json = (r: Res) =>
      route.fulfill({ status: r.status, headers: CORS, contentType: "application/json", body: JSON.stringify(r.body) });
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: CORS, body: "" });
    if (!m.local.ping) return route.abort("connectionrefused");
    const body = (): Record<string, unknown> => {
      try {
        return (req.postDataJSON() as Record<string, unknown>) ?? {};
      } catch {
        return {};
      }
    };
    if (p === "/ping") return json({ status: 200, body: m.local.ping });
    if (p === "/pair" && req.method() === "POST") {
      const b = body();
      m.local.pairs.push(b);
      return json(m.local.pair(b));
    }
    if (p === "/update" && req.method() === "POST") {
      const b = body();
      m.local.updates.push(b);
      return json(m.local.update(b));
    }
    if (p === "/update-progress") return json({ status: 200, body: m.local.progress });
    return json({ status: 404, body: { error: "not_found" } });
  });
  await page.route(/\/api\/(v1|auth-ext|auth)\//, async (route: Route, req: Request) => {
    const u = new URL(req.url());
    const p = u.pathname;
    const json = (status: number, b: unknown) =>
      route.fulfill({ status, contentType: "application/json", body: JSON.stringify(b) });
    if (p === "/api/v1/bridge/devices" && req.method() === "GET") {
      m.reads += 1;
      const h = m.listHold;
      if (h) await h.wait;
      if (m.listStatus !== 200) return json(m.listStatus, { error: "connectivity", code: "E-PAGE-007" });
      return json(200, { data: m.devices, meta: {} });
    }
    if (p === "/api/v1/bridge/pairing-codes" && req.method() === "POST") {
      m.codes += 1;
      if (m.codeStatus !== 201) return json(m.codeStatus, { error: "connectivity", code: "E-PAGE-007" });
      return json(201, { data: { code: CODE, expires_at: new Date(Date.now() + 600_000).toISOString() } });
    }
    if (p === "/api/v1/bridge/releases/latest") {
      m.latestQueries.push(u.search);
      const r = m.latest ?? { status: 200, body: { data: { released: false } } };
      return json(r.status, r.body);
    }
    const d = /^\/api\/v1\/bridge\/releases\/(\w+)\/file$/.exec(p);
    if (d) {
      m.downloads.push({ os: d[1]!, search: u.search });
      if (m.download) return json(m.download.status, { error: m.download.code.toLowerCase(), code: m.download.code });
      return route.fulfill({ status: 200, contentType: "application/octet-stream", body: "Kaname-Bridge" });
    }
    const pr = /^\/api\/v1\/bridge\/devices\/([^/]+)\/probe$/.exec(p);
    if (pr && req.method() === "POST") {
      m.probes.push({ id: pr[1]!, body: req.postDataJSON() });
      const h = m.probeHold;
      if (h) await h.wait;
      const r = m.probe ?? { status: 200, body: { data: { probe_id: D3, state: "checking", asked_at: T.asked } } };
      return json(r.status, r.body);
    }
    return json(404, { error: "not_found", code: "NOT_FOUND" });
  });
  return m;
}
export async function open(page: Page, width = 1440, height = 1000) {
  await page.setViewportSize({ width, height });
  const res = await page.goto("/setup/bridge");
  expect(res?.status()).toBe(200);
  await expect(page.locator(BODY)).toBeAttached();
}
export const dialog = (page: Page) => page.locator(".k-dialog");
export const step = (page: Page, n: number) => dialog(page).locator(".k-steps > li").nth(n);
export const row = (page: Page, name = MAC) => page.locator(`${BODY} .k-pc-row`, { hasText: name });
export const pill = (page: Page, name = MAC) => row(page, name).locator(".k-pc-name > .k-pc-pill:not(.k-pc-pill-off)");
export const card = (page: Page) => page.locator(`${BODY} .k-pc-this`);
export const steps = (scope: ReturnType<Page["locator"]>, label = "1 往復の確かめ") =>
  scope.locator(`ol[aria-label="${label}"]`);
export const stateOf = (ol: ReturnType<Page["locator"]>) =>
  ol.locator("li").evaluateAll((xs) => xs.map((x) => x.getAttribute("data-state")));
export const again = (scope: ReturnType<Page["locator"]>) => scope.getByRole("button", { name: "もう一度確かめる" });
export const overflowX = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
export const wakeFrames = (page: Page) => page.locator('iframe[src="kaname-bridge://open"]');

export const UPDATING = (a: string, b: string) => ({
  running: true,
  version: "1.0.5",
  steps: [
    { text: "最新（v1.0.5）を受け取る", state: a },
    { text: "置き換えて開き直す", state: b },
  ],
  message: null,
});
