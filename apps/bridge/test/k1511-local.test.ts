// K-1511「この PC の中だけの口（127.0.0.1）：開発用と本番の分け・置き換えの口・口がふさがったとき」の試験。行 ID（K1511-BRG-…）は 11_tickets/K-1511.md の表の行と 1 対 1。
//   本物の startLocalServer を番号 0（空いている番号）で開き、本物の http で叩く。依存（claim・update など）は試験の作り物。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import type { AddressInfo, Server } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { startLocalServer } from "../src/local";

const DEV_ORIGIN = "http://127.0.0.1:3124";
const PROD_ORIGIN = "https://app.kaname.example";
type Deps = Parameters<typeof startLocalServer>[0];
const servers: Server[] = [];
afterEach(async () => {
  await Promise.all(servers.splice(0).map((s) => new Promise<void>((r) => s.close(() => r()))));
});

const base: Deps = {
  version: "0.261206.1200",
  deviceLabel: () => "高本の MacBook",
  connected: () => true,
  claim: async () => ({ ok: true }),
  check: async () => [],
  installClaude: async () => ({ ok: true, message: "" }),
  loginStart: async () => ({ ok: true, message: "" }),
  loginCode: async () => ({ ok: true, message: "" }),
  loginCancel: () => undefined,
};
async function open(over: Record<string, unknown> = {}, port = 0): Promise<{ url: string; srv: Server }> {
  const srv = startLocalServer({ ...base, ...over } as Deps, port);
  servers.push(srv);
  await new Promise<void>((r) => (srv.listening ? r() : srv.once("listening", () => r())));
  return { url: `http://127.0.0.1:${(srv.address() as AddressInfo).port}`, srv };
}
const get = async (url: string, path: string, origin = DEV_ORIGIN) => {
  const r = await fetch(`${url}${path}`, { headers: { origin } });
  return { status: r.status, body: (await r.json()) as Record<string, unknown> };
};
const post = async (url: string, path: string, body: string | null, origin = DEV_ORIGIN) => {
  const r = await fetch(`${url}${path}`, {
    method: "POST",
    headers: { origin, "content-type": "application/json" },
    ...(body === null ? {} : { body }),
  });
  return { status: r.status, body: (await r.json()) as Record<string, unknown> };
};

describe("K-1511 /ping（画面がこの PC の Bridge を見分ける）", () => {
  it("K1511-BRG-043 /ping は前の欄（app・version・device_label・connected・device_id）に、channel・api_base・port・verify（確かめの状態）・verify_reason を足して返す", async () => {
    const { url } = await open({
      channel: "dev",
      apiBase: "http://127.0.0.1:3011",
      port: 38618,
      verify: () => ({ state: "failed", at: "2026-12-06T05:01:00.000Z", reason: "自分の AI が動きませんでした" }),
      deviceId: () => "d1",
    });
    const r = await get(url, "/ping");
    expect(r.status).toBe(200);
    expect(r.body).toEqual({
      app: "kaname-bridge",
      version: "0.261206.1200",
      device_label: "高本の MacBook",
      connected: true,
      device_id: "d1",
      channel: "dev",
      api_base: "http://127.0.0.1:3011",
      port: 38618,
      verify: "failed",
      verify_reason: "自分の AI が動きませんでした",
    });
  });

  it("K1511-BRG-044 前からの呼び手（新しい依存を渡さない）：channel・api_base・port・verify・verify_reason は null で返り、前の欄は今のまま", async () => {
    const { url } = await open();
    const r = await get(url, "/ping");
    expect(r.body).toMatchObject({
      app: "kaname-bridge",
      connected: true,
      device_id: null,
      channel: null,
      api_base: null,
      port: null,
      verify: null,
      verify_reason: null,
    });
  });
});

describe("K-1511 受ける画面の出どころ（開発用と本番が触れ合わない）", () => {
  it("K1511-BRG-045 守り（本番の Bridge）：origins に本番の画面だけを渡すと、本番の画面からは 200、開発用の画面（127.0.0.1:3124）からは 403 {error: forbidden}", async () => {
    const { url } = await open({ origins: [PROD_ORIGIN], channel: "prod" });
    expect((await get(url, "/ping", PROD_ORIGIN)).status).toBe(200);
    const ng = await get(url, "/ping", DEV_ORIGIN);
    expect(ng).toEqual({ status: 403, body: { error: "forbidden" } });
  });

  it("K1511-BRG-046 守り（開発用の Bridge・origins を渡さない＝前からの既定）：開発用の画面からは 200、本番の画面からは 403 {error: forbidden}", async () => {
    const { url } = await open({ channel: "dev" });
    expect((await get(url, "/ping", DEV_ORIGIN)).status).toBe(200);
    expect(await get(url, "/ping", PROD_ORIGIN)).toEqual({ status: 403, body: { error: "forbidden" } });
  });
});

describe("K-1511 置き換えの口（POST /update・GET /update-progress）", () => {
  const withUpdate = (r: unknown, calls: (string | undefined)[]) => ({
    update: async (code?: string) => (calls.push(code), r),
  });

  it("K1511-BRG-047 入口（本文なし）：update を接続コードなしで 1 回呼び、置き換えを始めたら 202 {state: updating, version}", async () => {
    const calls: (string | undefined)[] = [];
    const { url } = await open(withUpdate({ ok: true, state: "updating", version: "0.261206.1300" }, calls));
    const r = await post(url, "/update", null);
    expect(r).toEqual({ status: 202, body: { state: "updating", version: "0.261206.1300" } });
    expect(calls).toEqual([undefined]);
  });

  it("K1511-BRG-048 表記ゆらぎ（接続コード）：前後の空白・小文字・全角（ＫＮＭ－ＡＢ１２）は、NFKC でそろえて前後の空白を落とし大文字にしてから update に渡す", async () => {
    const calls: (string | undefined)[] = [];
    const { url } = await open(withUpdate({ ok: true, state: "updating", version: "0.261206.1300" }, calls));
    await post(url, "/update", JSON.stringify({ code: " knm-ab12 " }));
    await post(url, "/update", JSON.stringify({ code: "ＫＮＭ－ＡＢ１２" }));
    expect(calls).toEqual(["KNM-AB12", "KNM-AB12"]);
  });

  it("K1511-BRG-049 状態の分け：最新なら 200 {state: latest}・別のアカウント／置き換えられない／つないでいないは 409 {reason, message}・接続コードが通らないは 400・Kaname に届かないは 502", async () => {
    const cases: [unknown, number, Record<string, unknown>][] = [
      [{ ok: true, state: "latest" }, 200, { state: "latest" }],
      [{ ok: false, reason: "other_account", message: "別" }, 409, { reason: "other_account", message: "別" }],
      [{ ok: false, reason: "blocked", message: "書けない" }, 409, { reason: "blocked", message: "書けない" }],
      [{ ok: false, reason: "not_connected", message: "まだ" }, 409, { reason: "not_connected", message: "まだ" }],
      [
        { ok: false, reason: "bad_code", message: "その接続コードは使えません" },
        400,
        { reason: "bad_code", message: "その接続コードは使えません" },
      ],
      [{ ok: false, reason: "unreachable", message: "届かない" }, 502, { reason: "unreachable", message: "届かない" }],
    ];
    for (const [ret, status, body] of cases) {
      const { url } = await open(withUpdate(ret, []));
      expect(await post(url, "/update", null), JSON.stringify(ret)).toEqual({ status, body });
    }
  });

  it("K1511-BRG-050 入力（本文が読めない）：JSON でない・配列・null の本文は 400 {error: bad_request} で、update を呼ばない", async () => {
    const calls: (string | undefined)[] = [];
    const { url } = await open(withUpdate({ ok: true, state: "latest" }, calls));
    for (const b of ["{", "[1]", "null", '"KNM-AB12"']) {
      expect(await post(url, "/update", b), b).toEqual({ status: 400, body: { error: "bad_request" } });
    }
    expect(calls).toEqual([]);
  });

  it("K1511-BRG-051 守り（総当たり）：接続コードを付けた POST /update は /pair と同じ数え（1 分に 5 回）で、6 回目は 429 {message: 試しすぎです。1 分おいてください}。コードを付けない呼び出しは数えない", async () => {
    const { url } = await open(withUpdate({ ok: false, reason: "bad_code", message: "x" }, []));
    for (let i = 0; i < 3; i++) expect((await post(url, "/update", null)).status).toBe(400);
    for (let i = 0; i < 5; i++)
      expect((await post(url, "/update", JSON.stringify({ code: `KNM-000${i}` }))).status).toBe(400);
    expect(await post(url, "/update", JSON.stringify({ code: "KNM-0009" }))).toEqual({
      status: 429,
      body: { message: "試しすぎです。1 分おいてください" },
    });
  });

  it("K1511-BRG-052 進み：GET /update-progress は updateProgress の値をそのまま返し、渡されていなければ {running: false, version: null, steps: [], message: null}", async () => {
    const p = {
      running: true,
      version: "0.261206.1300",
      steps: [
        { text: "最新（v0.261206.1300）を受け取る", state: "done" },
        { text: "置き換えて開き直す", state: "now" },
      ],
      message: "いまの仕事が終わってから置き換えます",
    };
    const a = await open({ updateProgress: () => p });
    expect(await get(a.url, "/update-progress")).toEqual({ status: 200, body: p });
    const b = await open();
    expect(await get(b.url, "/update-progress")).toEqual({
      status: 200,
      body: { running: false, version: null, steps: [], message: null },
    });
  });

  it("K1511-BRG-055 入口（向きの違い）：GET /update と POST /update-progress は 404 {error: not_found}", async () => {
    const { url } = await open(withUpdate({ ok: true, state: "latest" }, []));
    expect(await get(url, "/update")).toEqual({ status: 404, body: { error: "not_found" } });
    expect(await post(url, "/update-progress", null)).toEqual({ status: 404, body: { error: "not_found" } });
  });
});

describe("K-1511 /pair の接続コードと、口がふさがったとき", () => {
  it("K1511-BRG-053 表記ゆらぎ（/pair の接続コード）：全角・小文字・前後の空白のコードは、/update と同じそろえ方で claim に渡る（ＫＮＭ－ａｂ１２ → KNM-AB12）", async () => {
    const codes: string[] = [];
    const { url } = await open({ claim: async (c: string) => (codes.push(c), { ok: true }) });
    const r = await post(url, "/pair", JSON.stringify({ code: " ＫＮＭ－ａｂ１２ " }));
    expect(r.status).toBe(201);
    expect(codes).toEqual(["KNM-AB12"]);
  });

  it('K1511-BRG-054 失敗（口の番号を別のアプリが使っている）：同じ番号で 2 つ目を開くと onListenError が "EADDRINUSE" で 1 回だけ呼ばれ、先に開いた口は答え続ける', async () => {
    const first = await open();
    const port = Number(new URL(first.url).port);
    const errs: string[] = [];
    const second = startLocalServer({ ...base, onListenError: (code: string) => errs.push(code) } as Deps, port);
    servers.push(second);
    const t0 = Date.now();
    while (errs.length === 0 && Date.now() - t0 < 3_000) await new Promise((r) => setTimeout(r, 20));
    await new Promise((r) => setTimeout(r, 100));
    expect(errs).toEqual(["EADDRINUSE"]);
    expect((await get(first.url, "/ping")).status).toBe(200);
  });
});
