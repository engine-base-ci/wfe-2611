// K-1511「開発用と本番を分ける（つなぎ先・口・保存場所・名前）・UA を 1 か所に・窓に出す状態の文」の試験。行 ID（K1511-BRG-…）は 11_tickets/K-1511.md の表の行と 1 対 1。
//   新しいファイル（apps/bridge/src/channel.ts・ua.ts・status.ts）は試験の中で読む（実装の前の切る段の確かめで、ファイルが無いことをファイルの外の赤にしない）。
//   main.ts は electron を読むので vitest から動かせない。結線の行（015・066・067）は main.ts と src の字を読んで確かめる。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { deviceOf } from "../../../packages/auth/src/device";
import { version as VERSION } from "../package.json";

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "src");
const channel = async () => await import("../src/channel");
const ua = async () => await import("../src/ua");
const status = async () => await import("../src/status");
const noEnv = (): string | undefined => undefined;
const envOf =
  (m: Record<string, string>) =>
  (k: string): string | undefined =>
    m[k];
const PROD_META = { api_base: "https://api.kaname.example", web_base: "https://app.kaname.example" };

const TARGET_MISSING = "本番の Bridge のつなぎ先が組み込まれていません。Kaname の画面から入れ直してください";
const TARGET_LOOPBACK = "本番の Bridge は、この PC の中（127.0.0.1・localhost）にはつなぎません";
const TARGET_NOT_HTTPS = "本番の Bridge のつなぎ先は https で始まる必要があります";
const TARGET_BAD = "本番の Bridge のつなぎ先が URL の形ではありません";

describe("K-1511 開発用と本番を分ける（channel.ts）", () => {
  it("K1511-BRG-001 入口：配布物（isPackaged true）は本番 prod、配布物でない起動（electron dist/main.js）は開発用 dev", async () => {
    const { channelOf } = await channel();
    expect(channelOf(true)).toBe("prod");
    expect(channelOf(false)).toBe("dev");
  });

  it("K1511-BRG-002 対象の状態（開発用の既定）：つなぎ先 127.0.0.1:3011・画面 127.0.0.1:3124・受ける画面の出どころ 3 つ・口 38618・名前「Kaname Bridge（開発用）」・保存場所の名前「Kaname Bridge Dev」", async () => {
    const { targetOf, DEV_PORT, PROD_PORT } = await channel();
    expect(DEV_PORT).toBe(38618);
    expect(PROD_PORT).toBe(38617);
    expect(targetOf("dev", undefined, noEnv)).toEqual({
      ok: true,
      target: {
        channel: "dev",
        apiBase: "http://127.0.0.1:3011",
        webBase: "http://127.0.0.1:3124",
        webOrigins: ["http://127.0.0.1:3124", "http://localhost:3124", "http://127.0.0.1:3123"],
        port: 38618,
        appName: "Kaname Bridge（開発用）",
        dataDirName: "Kaname Bridge Dev",
      },
    });
  });

  it("K1511-BRG-003 入力（開発用の環境変数）：KANAME_API_BASE・KANAME_WEB_BASE は末尾の / を落として使い、KANAME_WEB_ORIGINS は , で分けて前後の空白を落とす（空は捨てる）", async () => {
    const { targetOf } = await channel();
    const r = targetOf(
      "dev",
      undefined,
      envOf({
        KANAME_API_BASE: "http://127.0.0.1:4011/",
        KANAME_WEB_BASE: "http://127.0.0.1:4124/",
        KANAME_WEB_ORIGINS: " http://127.0.0.1:4124 , http://localhost:4124,,",
      }),
    );
    expect(r).toMatchObject({
      ok: true,
      target: {
        apiBase: "http://127.0.0.1:4011",
        webBase: "http://127.0.0.1:4124",
        webOrigins: ["http://127.0.0.1:4124", "http://localhost:4124"],
        port: 38618,
      },
    });
  });

  it("K1511-BRG-004 対象の状態（本番・組み込んだつなぎ先）：package.json の kaname の欄（api_base・web_base）を使い、口 38617・名前と保存場所の名前は「Kaname Bridge」（前からの置き場のまま）・受ける出どころは画面の origin 1 つ", async () => {
    const { targetOf } = await channel();
    expect(targetOf("prod", PROD_META, noEnv)).toEqual({
      ok: true,
      target: {
        channel: "prod",
        apiBase: "https://api.kaname.example",
        webBase: "https://app.kaname.example",
        webOrigins: ["https://app.kaname.example"],
        port: 38617,
        appName: "Kaname Bridge",
        dataDirName: "Kaname Bridge",
      },
    });
  });

  it("K1511-BRG-005 守り（本番につなぎ先が無い）：組み込みも環境変数も無ければ、開発用の 127.0.0.1 に倒さず ok false・理由「本番の Bridge のつなぎ先が組み込まれていません。Kaname の画面から入れ直してください」", async () => {
    const { targetOf } = await channel();
    expect(targetOf("prod", undefined, noEnv)).toEqual({ ok: false, reason: TARGET_MISSING });
    expect(targetOf("prod", { api_base: "https://api.kaname.example" }, noEnv)).toEqual({
      ok: false,
      reason: TARGET_MISSING,
    });
  });

  it("K1511-BRG-006 守り（本番がこの PC の中を指す）：127.0.0.0/8・localhost・::1・*.localhost を指すつなぎ先は、組み込みでも環境変数でも ok false・理由「本番の Bridge は、この PC の中（127.0.0.1・localhost）にはつなぎません」", async () => {
    const { targetOf } = await channel();
    for (const api of [
      "https://127.0.0.1:3011",
      "https://127.0.0.5",
      "https://localhost",
      "https://[::1]:3011",
      "https://app.localhost",
    ]) {
      expect(targetOf("prod", { ...PROD_META, api_base: api }, noEnv), api).toEqual({
        ok: false,
        reason: TARGET_LOOPBACK,
      });
    }
    expect(targetOf("prod", PROD_META, envOf({ KANAME_API_BASE: "http://127.0.0.1:3011" }))).toEqual({
      ok: false,
      reason: TARGET_LOOPBACK,
    });
    expect(targetOf("prod", { ...PROD_META, web_base: "https://localhost:3124" }, noEnv)).toEqual({
      ok: false,
      reason: TARGET_LOOPBACK,
    });
  });

  it("K1511-BRG-007 守り（本番が https でない）：http のつなぎ先（この PC の外）は ok false・理由「本番の Bridge のつなぎ先は https で始まる必要があります」", async () => {
    const { targetOf } = await channel();
    expect(targetOf("prod", { ...PROD_META, api_base: "http://api.kaname.example" }, noEnv)).toEqual({
      ok: false,
      reason: TARGET_NOT_HTTPS,
    });
    expect(targetOf("prod", { ...PROD_META, web_base: "http://app.kaname.example" }, noEnv)).toEqual({
      ok: false,
      reason: TARGET_NOT_HTTPS,
    });
  });

  it("K1511-BRG-008 入力（組み込みの欄の形）：kaname の欄が無い・入れ物でない・字でない欄は「無い」と同じ（TARGET_MISSING）。URL として読めない字は理由「本番の Bridge のつなぎ先が URL の形ではありません」", async () => {
    const { targetOf } = await channel();
    for (const meta of [
      null,
      "https://api.kaname.example",
      [],
      { api_base: 1, web_base: 2 },
      { web_base: "https://app.kaname.example" },
    ]) {
      expect(targetOf("prod", meta, noEnv), JSON.stringify(meta)).toEqual({ ok: false, reason: TARGET_MISSING });
    }
    expect(targetOf("prod", { ...PROD_META, api_base: "api.kaname.example" }, noEnv)).toEqual({
      ok: false,
      reason: TARGET_BAD,
    });
  });

  it("K1511-BRG-009 守り（本番の受ける出どころ）：web_origins のうち、この PC の中と http の物は捨て、https の物だけを受ける（字でない物も捨てる）", async () => {
    const { targetOf } = await channel();
    const r = targetOf(
      "prod",
      {
        ...PROD_META,
        web_origins: [
          "https://app.kaname.example",
          "http://127.0.0.1:3124",
          "http://localhost:3124",
          3,
          "http://x.example",
          "https://x.example",
        ],
      },
      noEnv,
    );
    expect(r).toMatchObject({ ok: true, target: { webOrigins: ["https://app.kaname.example", "https://x.example"] } });
  });

  it("K1511-BRG-010 表記ゆらぎ：前後の空白・大文字の scheme と host・末尾の / のあるつなぎ先は、空白を落とし URL の形（小文字・末尾の / なし）にそろえる", async () => {
    const { targetOf } = await channel();
    const r = targetOf(
      "prod",
      { api_base: " HTTPS://API.Kaname.Example/ ", web_base: "https://APP.kaname.example/" },
      noEnv,
    );
    expect(r).toMatchObject({
      ok: true,
      target: {
        apiBase: "https://api.kaname.example",
        webBase: "https://app.kaname.example",
        webOrigins: ["https://app.kaname.example"],
      },
    });
  });

  it("K1511-BRG-011 入口（本番で環境変数を差す：staging の確かめ）：KANAME_API_BASE・KANAME_WEB_BASE があれば組み込みより先に使う（https でこの PC の外のときだけ）", async () => {
    const { targetOf } = await channel();
    const r = targetOf(
      "prod",
      PROD_META,
      envOf({
        KANAME_API_BASE: "https://staging-api.kaname.example",
        KANAME_WEB_BASE: "https://staging.kaname.example",
      }),
    );
    expect(r).toMatchObject({
      ok: true,
      target: {
        apiBase: "https://staging-api.kaname.example",
        webBase: "https://staging.kaname.example",
        webOrigins: ["https://staging.kaname.example"],
        port: 38617,
      },
    });
  });
});

describe("K-1511 Kaname に名乗る印と窓の印（ua.ts）", () => {
  it("K1511-BRG-012 入力（OS ごとの印）：bridgeUaFor は darwin を (Macintosh; Mac OS X)・win32 を (Windows NT 10.0)・ほかは OS の名前そのままで括る（前からの BRIDGE_UA と同じ字）", async () => {
    const u = await ua();
    expect(u.bridgeUaFor("darwin")).toBe(`Kaname-Bridge/${VERSION} (Macintosh; Mac OS X)`);
    expect(u.bridgeUaFor("win32")).toBe(`Kaname-Bridge/${VERSION} (Windows NT 10.0)`);
    expect(u.bridgeUaFor("linux")).toBe(`Kaname-Bridge/${VERSION} (linux)`);
    expect(u.BRIDGE_UA).toBe(u.bridgeUaFor(process.platform));
  });

  it("K1511-BRG-013 口に名乗る印：BRIDGE_UA は Kaname-Bridge/<package.json の版> (<OS>) で、pairing.ts の BRIDGE_UA と同じ字。Kaname の端末の見分け（packages/auth の deviceOf）は bridge と読む", async () => {
    const u = await ua();
    const pairing = await import("../src/pairing");
    expect(u.BRIDGE_UA.startsWith(`Kaname-Bridge/${VERSION} (`)).toBe(true);
    expect(pairing.BRIDGE_UA).toBe(u.BRIDGE_UA);
    expect(deviceOf(u.BRIDGE_UA)?.startsWith("bridge/")).toBe(true);
  });

  it("K1511-BRG-014 窓の印：windowUa は元の UA の後に「 KanameBridge/<版>」を 1 回だけ足す（2 回かけても 1 つ）。窓の中で入った画面のセッションを Bridge の端末と読ませない（deviceOf が bridge と読まない・/Kaname-Bridge/i に当たらない）", async () => {
    const u = await ua();
    const chrome =
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";
    const w = u.windowUa(chrome);
    expect(w).toBe(`${chrome} KanameBridge/${VERSION}`);
    expect(u.windowUa(w)).toBe(w);
    expect(/Kaname-Bridge/i.test(w)).toBe(false);
    expect(deviceOf(w)?.startsWith("bridge/")).toBe(false);
  });

  it("K1511-BRG-015 1 か所：apps/bridge/src の .ts のうち ua.ts のほかに「Kaname-Bridge/」「KanameBridge/」の字が無い（印は ua.ts だけで組む）", () => {
    const files: string[] = [];
    const walk = (d: string): void => {
      for (const e of readdirSync(d, { withFileTypes: true })) {
        const p = join(d, e.name);
        if (e.isDirectory()) walk(p);
        else if (e.name.endsWith(".ts") && !e.name.endsWith(".test.ts")) files.push(p);
      }
    };
    walk(SRC);
    const hits = files
      .filter((f) => relative(SRC, f) !== "ua.ts")
      .filter((f) => /Kaname-Bridge\/|KanameBridge\//.test(readFileSync(f, "utf8")))
      .map((f) => relative(SRC, f));
    expect(hits).toEqual([]);
    expect(files.map((f) => relative(SRC, f))).toContain("ua.ts");
  });
});

describe("K-1511 窓に出す状態の文（status.ts）", () => {
  const T0 = "2026-12-06T05:00:00.000Z";
  const T1 = "2026-12-06T05:01:00.000Z";
  const loop = (over: Record<string, unknown> = {}) => ({
    alive: true,
    lastBeatAt: T1,
    working: null,
    lastError: null,
    verify: null,
    ...over,
  });
  const base = { connected: true, connectedAt: T0, targetError: null, portError: null, port: 38617 };
  const NOT_CONNECTED = "まだつないでいません。Kaname の画面の「PC をつなぐ」から接続コードを入れてください";
  const CHECKING = "使えるか確かめています（自分の AI で 1 往復）…";
  const READY = "使えます（自分の AI で 1 往復を確かめました）";

  it("K1511-BRG-016 利用者の状態（つないでいない）：wait・「まだつないでいません。…」", async () => {
    const { statusOf } = await status();
    expect(statusOf({ ...base, connected: false, connectedAt: null, loop: loop() } as never)).toEqual({
      kind: "wait",
      text: NOT_CONNECTED,
    });
  });

  it("K1511-BRG-017 対象の状態（つないだが確かめの仕事がまだ来ない）：使えるとは出さず wait・「使えるか確かめています（自分の AI で 1 往復）…」", async () => {
    const { statusOf } = await status();
    expect(statusOf({ ...base, loop: loop() } as never)).toEqual({ kind: "wait", text: CHECKING });
  });

  it("K1511-BRG-018 対象の状態（確かめている）：verify checking も wait・同じ文", async () => {
    const { statusOf } = await status();
    expect(statusOf({ ...base, loop: loop({ verify: { state: "checking", at: T1, reason: null } }) } as never)).toEqual(
      {
        kind: "wait",
        text: CHECKING,
      },
    );
  });

  it("K1511-BRG-019 対象の状態（確かめが通った）：つないだ時刻の後の ready は ok・「使えます（自分の AI で 1 往復を確かめました）」", async () => {
    const { statusOf } = await status();
    expect(statusOf({ ...base, loop: loop({ verify: { state: "ready", at: T1, reason: null } }) } as never)).toEqual({
      kind: "ok",
      text: READY,
    });
  });

  it("K1511-BRG-020 時間（つなぎ直した後の古い確かめ）：ready の時刻がつないだ時刻より前なら、使えるとは出さず「確かめています」", async () => {
    const { statusOf } = await status();
    expect(
      statusOf({ ...base, connectedAt: T1, loop: loop({ verify: { state: "ready", at: T0, reason: null } }) } as never),
    ).toEqual({ kind: "wait", text: CHECKING });
  });

  it("K1511-BRG-021 失敗（確かめが通らない）：ng・「確かめが通りませんでした：<理由>」", async () => {
    const { statusOf } = await status();
    const reason = "自分の AI が動きませんでした（Claude Code にログインしていません）";
    expect(statusOf({ ...base, loop: loop({ verify: { state: "failed", at: T1, reason } }) } as never)).toEqual({
      kind: "ng",
      text: `確かめが通りませんでした：${reason}`,
    });
  });

  it("K1511-BRG-022 失敗（Kaname と話せない）：輪の lastError があれば、前に ready でも ng・lastError の字そのまま", async () => {
    const { statusOf } = await status();
    const lastError = "この端末の接続は切れています。つなぎ直してください";
    expect(
      statusOf({
        ...base,
        loop: loop({ alive: false, lastError, verify: { state: "ready", at: T1, reason: null } }),
      } as never),
    ).toEqual({ kind: "ng", text: lastError });
  });

  it("K1511-BRG-023 守り（本番につなぎ先が無い）：つなぎ先の誤りは何より先に ng・その理由の字そのまま（つながっていても）", async () => {
    const { statusOf } = await status();
    expect(
      statusOf({
        ...base,
        targetError: TARGET_MISSING,
        loop: loop({ verify: { state: "ready", at: T1, reason: null } }),
      } as never),
    ).toEqual({ kind: "ng", text: TARGET_MISSING });
  });

  it("K1511-BRG-024 失敗（この PC の口を別のアプリが使っている）：ng・「この PC の口 <番号> を別のアプリが使っています。Kaname の画面からこの Bridge が見えません」（つなぎ先の誤りの次・つないでいなくても）", async () => {
    const { statusOf } = await status();
    expect(
      statusOf({
        ...base,
        connected: false,
        connectedAt: null,
        portError: "EADDRINUSE",
        port: 38618,
        loop: loop(),
      } as never),
    ).toEqual({
      kind: "ng",
      text: "この PC の口 38618 を別のアプリが使っています。Kaname の画面からこの Bridge が見えません",
    });
  });
});

describe("K-1511 起動の結線（main.ts の字を読む）", () => {
  const main = readFileSync(join(SRC, "main.ts"), "utf8");

  it('K1511-BRG-073 守り（開発用と本番が混ざらない起動の順）：main.ts は channelOf と targetOf でつなぎ先を決め、app.setName と app.setPath("userData" を requestSingleInstanceLock より前に呼ぶ（二重に立てない鍵は保存場所ごと）。127.0.0.1・localhost の字と KANAME_API_BASE を直に読む行を持たない', () => {
    expect(main).toContain("channelOf(");
    expect(main).toContain("targetOf(");
    const lock = main.indexOf("requestSingleInstanceLock(");
    const name = main.indexOf("app.setName(");
    const path = main.indexOf('app.setPath("userData"');
    expect(lock).toBeGreaterThan(0);
    expect(name).toBeGreaterThan(0);
    expect(path).toBeGreaterThan(0);
    expect(name).toBeLessThan(lock);
    expect(path).toBeLessThan(lock);
    expect(main).not.toMatch(/127\.0\.0\.1|localhost/);
    expect(main).not.toContain('bridgeEnv("KANAME_API_BASE")');
    expect(main).not.toContain('bridgeEnv("KANAME_WEB_BASE")');
  });

  it("K1511-BRG-074 結線：この PC の口は target の番号と出どころで開き（startLocalServer に target.port・origins: target.webOrigins）、窓の UA は ua.ts の windowUa で付ける（2 つの窓とも）", () => {
    expect(main).toMatch(/startLocalServer\([\s\S]*origins:\s*target\.webOrigins[\s\S]*target\.port/);
    expect((main.match(/windowUa\(/g) ?? []).length).toBeGreaterThanOrEqual(2);
  });
});
