// K-1511「古ければ最新に置き換えてつなぐ・二重に入らない」の試験（apps/bridge/src/update.ts の updateNow・progress・replaceAndConnect）。
//   行 ID（K1511-BRG-…）は 11_tickets/K-1511.md の表の行と 1 対 1。
//   本物の http で Kaname の代わり（目録と中身）を立て、本物の startUpdater を Windows の配布物の形（platform win32・isPackaged true）で動かす。
//   入れ替えのインストーラは起こさず、launch（試験だけの差し口）で受けた引数を見る。CI の台（Linux）でも流れる。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { createHash } from "node:crypto";
import { createServer, type Server } from "node:http";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startUpdater } from "../src/update";

const CURRENT = "0.261201.1000";
const NEW = "0.261206.1300";
const NAME = `Kaname-Bridge-Setup-${NEW}.exe`;
const BODY = Buffer.from("Kaname Bridge のインストーラ（試験）");
const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");
const TOKEN = "kpc_k1511update_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";

let server: Server;
let api = "";
let latest: unknown = { released: false };
let latestStatus = 200;
let fileHits = 0;
let latestHits = 0;
let fileMode: "ok" | "cut" = "ok";
beforeAll(async () => {
  server = createServer((req, res) => {
    const u = new URL(req.url ?? "/", "http://x");
    if (u.pathname === "/api/v1/bridge/releases/latest") {
      latestHits++;
      res.statusCode = latestStatus;
      res.setHeader("content-type", "application/json");
      return res.end(JSON.stringify(latestStatus === 200 ? { data: latest } : { error: "x" }));
    }
    if (u.pathname === `/api/v1/bridge/releases/${encodeURIComponent(NAME)}/file`) {
      fileHits++;
      if (fileMode === "cut") {
        res.statusCode = 500;
        return res.end();
      }
      res.setHeader("content-length", String(BODY.length));
      return res.end(BODY);
    }
    res.statusCode = 404;
    res.end();
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  const a = server.address();
  api = `http://127.0.0.1:${typeof a === "object" && a ? a.port : 0}`;
});
afterAll(() => server.close());

const publish = (version: string, over: Partial<{ sha256: string }> = {}) => {
  latest = {
    released: true,
    version,
    update: {
      name: NAME,
      url: `/api/v1/bridge/releases/${encodeURIComponent(NAME)}/file`,
      sha256: over.sha256 ?? sha(BODY),
      size: BODY.length,
    },
  };
};
const reset = () => {
  latest = { released: false };
  latestStatus = 200;
  fileHits = 0;
  latestHits = 0;
  fileMode = "ok";
};
const until = async (ok: () => boolean, ms = 15_000) => {
  const t0 = Date.now();
  while (!ok()) {
    if (Date.now() - t0 > ms) throw new Error("待ちきれませんでした");
    await new Promise((r) => setTimeout(r, 50));
  }
};
type Up = ReturnType<typeof startUpdater> & {
  updateNow: () => Promise<Record<string, unknown>>;
  progress: () => {
    running: boolean;
    version: string | null;
    steps: { text: string; state: string }[];
    message: string | null;
  };
};
/** 起動時の自動の見回り（released false で何もしない）が済んでから返す */
async function updater(over: Record<string, unknown> = {}) {
  const launched: { file: string; args: string[] }[] = [];
  let quits = 0;
  const u = startUpdater({
    apiBase: api,
    currentVersion: CURRENT,
    platform: "win32",
    arch: "x64",
    execPath: "C:\\Users\\x\\AppData\\Local\\Programs\\Kaname Bridge\\Kaname Bridge.exe",
    isPackaged: true,
    dir: join(mkdtempSync(join(tmpdir(), "kaname-k1511-")), "updates"),
    isBusy: () => false,
    onNote: () => undefined,
    quit: () => quits++,
    deviceToken: () => TOKEN,
    launch: (file: string, args: string[]) => launched.push({ file, args }),
    ...over,
  } as Parameters<typeof startUpdater>[0]) as Up;
  await new Promise((r) => setTimeout(r, 300));
  return { u, launched, quits: () => quits };
}

describe("K-1511 今すぐ置き換える（updateNow）", () => {
  it("K1511-BRG-056 対象の状態（もう最新）：{ok: true, state: latest} を返し、中身を受け取りに行かない", async () => {
    reset();
    const { u } = await updater();
    publish(CURRENT);
    expect(await u.updateNow()).toEqual({ ok: true, state: "latest" });
    expect(fileHits).toBe(0);
    u.stop();
  });

  it("K1511-BRG-057 利用者の状態（まだつないでいない）：PC の印が無ければ Kaname に聞きに行かず {ok: false, reason: not_connected, message}", async () => {
    reset();
    const { u } = await updater({ deviceToken: () => null });
    publish(NEW);
    const before = latestHits;
    expect(await u.updateNow()).toEqual({
      ok: false,
      reason: "not_connected",
      message:
        "この PC の Bridge がまだつながっていないので、最新の版を確かめられません。Kaname の画面からもう一度押してください",
    });
    expect(latestHits).toBe(before);
    u.stop();
  });

  it("K1511-BRG-058 失敗（Kaname に届かない）：{ok: false, reason: unreachable, message: Kaname に届かないので…}", async () => {
    reset();
    const { u } = await updater({ apiBase: "http://127.0.0.1:9" });
    expect(await u.updateNow()).toEqual({
      ok: false,
      reason: "unreachable",
      message: "Kaname に届かないので、最新の版を確かめられません。ネットワークを確かめてからもう一度押してください",
    });
    u.stop();
  });

  it("K1511-BRG-059 利用者の状態（PC の印がもう通らない：401）：not_connected と同じ答え", async () => {
    reset();
    const { u } = await updater();
    latestStatus = 401;
    expect(await u.updateNow()).toMatchObject({ ok: false, reason: "not_connected" });
    u.stop();
  });

  it("K1511-BRG-060 入口（開発用の起動）：新しい版があっても置き換えず {ok: false, reason: blocked, message: 新しい版（…）があります。開発中の起動なので入れ替えません}・中身を受け取らない", async () => {
    reset();
    const { u } = await updater({ isPackaged: false });
    publish(NEW);
    expect(await u.updateNow()).toEqual({
      ok: false,
      reason: "blocked",
      message: `新しい版（${NEW}）があります。開発中の起動なので入れ替えません`,
    });
    expect(fileHits).toBe(0);
    u.stop();
  });

  it("K1511-BRG-061 時間（仕事を動かしている間）：{ok: true, state: updating, version} をすぐ返し、受け取りが済むと進みは [受け取る done・置き換えて開き直す now]・message「いまの仕事が終わってから置き換えます」で、まだ入れ替えない", async () => {
    reset();
    let busy = true;
    const r = await updater({ isBusy: () => busy });
    publish(NEW);
    expect(await r.u.updateNow()).toEqual({ ok: true, state: "updating", version: NEW });
    await until(() => r.u.progress().message === "いまの仕事が終わってから置き換えます");
    expect(r.u.progress()).toEqual({
      running: true,
      version: NEW,
      steps: [
        { text: `最新（v${NEW}）を受け取る`, state: "done" },
        { text: "置き換えて開き直す", state: "now" },
      ],
      message: "いまの仕事が終わってから置き換えます",
    });
    expect(r.launched).toEqual([]);
    expect(r.quits()).toBe(0);
    busy = false;
    await until(() => r.launched.length > 0, 15_000);
    r.u.stop();
  }, 25_000);

  it("K1511-BRG-062 置き換え（仕事が無い）：受け取って確かめたインストーラを /S --force-run で 1 回だけ起こし、自分を 1 回だけ終える", async () => {
    reset();
    const r = await updater();
    publish(NEW);
    expect(await r.u.updateNow()).toEqual({ ok: true, state: "updating", version: NEW });
    await until(() => r.quits() > 0);
    expect(r.launched).toHaveLength(1);
    expect(r.launched[0]!.file.endsWith(NAME)).toBe(true);
    expect(r.launched[0]!.args).toEqual(["/S", "--force-run"]);
    expect(r.quits()).toBe(1);
    r.u.stop();
  });

  it("K1511-BRG-063 二重に入らない：続けて 2 回押しても同じ版の updating を返し、中身の受け取りもインストーラの起動も 1 回だけ", async () => {
    reset();
    const r = await updater();
    publish(NEW);
    const [a, b] = await Promise.all([r.u.updateNow(), r.u.updateNow()]);
    expect(a).toEqual({ ok: true, state: "updating", version: NEW });
    expect(b).toEqual({ ok: true, state: "updating", version: NEW });
    await until(() => r.quits() > 0);
    await new Promise((res) => setTimeout(res, 300));
    expect(fileHits).toBe(1);
    expect(r.launched).toHaveLength(1);
    r.u.stop();
  });

  it("K1511-BRG-064 失敗（指紋が目録と合わない）：進みの 1 段目が failed・message「受け取った中身を確かめられなかったので使いませんでした（指紋が目録と合いません）」・running false。インストーラは起こさず、いまの版のまま動く", async () => {
    reset();
    const r = await updater();
    publish(NEW, { sha256: "0".repeat(64) });
    expect(await r.u.updateNow()).toEqual({ ok: true, state: "updating", version: NEW });
    await until(() => !r.u.progress().running);
    expect(r.u.progress()).toEqual({
      running: false,
      version: NEW,
      steps: [
        { text: `最新（v${NEW}）を受け取る`, state: "failed" },
        { text: "置き換えて開き直す", state: "todo" },
      ],
      message: "受け取った中身を確かめられなかったので使いませんでした（指紋が目録と合いません）",
    });
    expect(r.launched).toEqual([]);
    expect(r.quits()).toBe(0);
    r.u.stop();
  });

  it("K1511-BRG-065 失敗（受け取りが途中で止まる）：1 段目が failed・message は「受け取りが途中で止まりました。もう一度押してください（」で始まる。もう一度押すと受け取りに行き直す（止まったままにならない）", async () => {
    reset();
    const r = await updater();
    publish(NEW);
    fileMode = "cut";
    await r.u.updateNow();
    await until(() => !r.u.progress().running);
    expect(r.u.progress().steps[0]).toEqual({ text: `最新（v${NEW}）を受け取る`, state: "failed" });
    expect(r.u.progress().message?.startsWith("受け取りが途中で止まりました。もう一度押してください（")).toBe(true);
    fileMode = "ok";
    const hits = fileHits;
    expect(await r.u.updateNow()).toEqual({ ok: true, state: "updating", version: NEW });
    await until(() => r.quits() > 0);
    expect(fileHits).toBe(hits + 1);
    r.u.stop();
  });

  it("K1511-BRG-072 失敗（手順 4 インストーラを起こすのが失敗：launch が投げる）：2 段目が failed・message「置き換えを始められませんでした。Kaname の画面から入れ直してください」・running false。自分を終えない（いまの版のまま動く）", async () => {
    reset();
    const r = await updater({
      launch: () => {
        throw new Error("spawn EACCES");
      },
    });
    publish(NEW);
    expect(await r.u.updateNow()).toEqual({ ok: true, state: "updating", version: NEW });
    await until(() => !r.u.progress().running);
    expect(r.u.progress()).toEqual({
      running: false,
      version: NEW,
      steps: [
        { text: `最新（v${NEW}）を受け取る`, state: "done" },
        { text: "置き換えて開き直す", state: "failed" },
      ],
      message: "置き換えを始められませんでした。Kaname の画面から入れ直してください",
    });
    expect(r.quits()).toBe(0);
    r.u.stop();
  });

  it("K1511-BRG-071 進みの既定：まだ何もしていなければ progress は {running: false, version: null, steps: [], message: null}", async () => {
    reset();
    const { u } = await updater();
    expect(u.progress()).toEqual({ running: false, version: null, steps: [], message: null });
    u.stop();
  });
});

describe("K-1511 置き換えてつなぐ（replaceAndConnect）", () => {
  const load = async () => await import("../src/update");
  const fakes = (connected: boolean, claimResult: unknown = { ok: true }) => {
    const calls: string[] = [];
    return {
      calls,
      deps: {
        connected: () => connected,
        claim: async (code: string) => (calls.push(`claim:${code}`), claimResult),
        updater: { updateNow: async () => (calls.push("updateNow"), { ok: true, state: "updating", version: NEW }) },
      },
    };
  };

  it("K1511-BRG-066 利用者の状態（つないでいない・接続コードなし）：claim も updateNow も呼ばず {ok: false, reason: not_connected, message}", async () => {
    const { replaceAndConnect } = await load();
    const f = fakes(false);
    expect(await replaceAndConnect(f.deps as never, undefined)).toEqual({
      ok: false,
      reason: "not_connected",
      message:
        "この PC の Bridge がまだつながっていないので、最新の版を確かめられません。Kaname の画面からもう一度押してください",
    });
    expect(f.calls).toEqual([]);
  });

  it("K1511-BRG-067 つないでいない・接続コードあり：先にそのコードでつなぎ（claim 1 回）、通ったら updateNow の答えをそのまま返す", async () => {
    const { replaceAndConnect } = await load();
    const f = fakes(false);
    expect(await replaceAndConnect(f.deps as never, "KNM-AB12")).toEqual({ ok: true, state: "updating", version: NEW });
    expect(f.calls).toEqual(["claim:KNM-AB12", "updateNow"]);
  });

  it("K1511-BRG-068 別のアカウント：claim が other_account なら置き換えず {ok: false, reason: other_account, message: claim の文}", async () => {
    const { replaceAndConnect } = await load();
    const f = fakes(false, {
      ok: false,
      reason: "other_account",
      message: "この PC の Bridge は、すでに別のアカウントでつながっています",
    });
    expect(await replaceAndConnect(f.deps as never, "KNM-AB12")).toEqual({
      ok: false,
      reason: "other_account",
      message: "この PC の Bridge は、すでに別のアカウントでつながっています",
    });
    expect(f.calls).toEqual(["claim:KNM-AB12"]);
  });

  it("K1511-BRG-069 失敗（接続コードが通らない）：claim のほかの失敗は置き換えず {ok: false, reason: bad_code, message: claim の文}", async () => {
    const { replaceAndConnect } = await load();
    const f = fakes(false, { ok: false, message: "その接続コードは使えません" });
    expect(await replaceAndConnect(f.deps as never, "KNM-AB12")).toEqual({
      ok: false,
      reason: "bad_code",
      message: "その接続コードは使えません",
    });
    expect(f.calls).toEqual(["claim:KNM-AB12"]);
  });

  it("K1511-BRG-070 もうつないでいる：接続コードがあっても claim せず（コードを使い切らない）、updateNow だけ", async () => {
    const { replaceAndConnect } = await load();
    const f = fakes(true);
    expect(await replaceAndConnect(f.deps as never, "KNM-AB12")).toEqual({ ok: true, state: "updating", version: NEW });
    expect(f.calls).toEqual(["updateNow"]);
  });
});
