// K-1572「Bridge の配布物を公開の置き場（GitHub の Releases）に置いて配る」の試験（実装より先に積む・D-192.10）。
//   配布物の頭（BRIDGE_RELEASE_BASE）が https://github.com/<持ち主>/<置き場>/releases/download/<札> の形のときだけ、
//   会社の置き場（STORAGE_*）の鍵で署名せず、口が 1 回だけ GitHub を引いて 302 の先（GitHub が出す期限つきの署名つきの URL）を渡す。
//   ほかの外の URL は今までどおり止める（provision は 1・受け取りは E-PAGE-007）。
//   GitHub には届かないので、試験の中だけ global の fetch を差し替える（github.com・*.githubusercontent.com・evil.example だけ偽の答え）。
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { publicReleaseBase } from "@kaname/config";
import { provisionBucket } from "@kaname/storage";
import { releaseState, resolvePublicAsset } from "../../../src/auth/bridge-release.js";
import { makeFixture, type Fixture } from "../fixture.js";

const FIXED_IP = "198.51.100.172";
const OWNER = "engine-base-ci";
const REPO = "wfe-2611";
const STAGING_BASE = `https://github.com/${OWNER}/${REPO}/releases/download/bridge-staging`;
const VERSION = "0.261216.1644";
const ZIP = `Kaname-Bridge-${VERSION}-universal-mac.zip`;
const DMG = `Kaname-Bridge-${VERSION}-universal.dmg`;
const EXE = `Kaname-Bridge-Setup-${VERSION}.exe`;
const MANIFEST = {
  version: VERSION,
  released_at: "2026-12-16T07:44:00Z",
  files: [
    { platform: "mac", arch: "universal", kind: "app", name: ZIP, sha256: "a".repeat(64), size: 192_000_000 },
    { platform: "mac", arch: "universal", kind: "installer", name: DMG, sha256: "b".repeat(64), size: 198_000_000 },
    { platform: "win", arch: "x64", kind: "installer", name: EXE, sha256: "c".repeat(64), size: 102_000_000 },
  ],
};
const SE = "2099-01-01T00:05:00Z";
const assetUrl = (name: string, se = SE) =>
  `https://release-assets.githubusercontent.com/github-production-release-asset/1/${encodeURIComponent(name)}?sp=r&sv=2018-11-09&sr=b&spr=https&se=${encodeURIComponent(se)}&rscd=attachment&sig=k1572sig`;
const redirectTo = (location: string, status = 302) => new Response(null, { status, headers: { location } });
const manifestReply = () =>
  new Response(JSON.stringify(MANIFEST), { status: 200, headers: { "content-type": "application/octet-stream" } });
/** 毎回別の札（目録の 1 分の覚えを試験どうしで混ぜない） */
const freshBase = () =>
  `https://github.com/${OWNER}/${REPO}/releases/download/bridge-k1572-${randomUUID().slice(0, 8)}`;

// ---------------------------------------------------------------- 偽の GitHub（global の fetch を差し替える）
type Route = (init?: RequestInit) => Response | Promise<Response>;
const routes = new Map<string, Route>();
const seen: { url: string; redirect: RequestRedirect | undefined; auth: string | null }[] = [];
/** URL を読んで host で見分ける（読めない URL は当たらない） */
const parse = (url: string): URL | null => {
  try {
    return new URL(url);
  } catch {
    return null;
  }
};
const hostOf = (url: string): string | null => parse(url)?.hostname ?? null;
const isGitHubHost = (host: string | null) =>
  host !== null && (host === "github.com" || host.endsWith(".githubusercontent.com"));
const outside = (url: string) => {
  const u = parse(url);
  if (u === null || u.protocol !== "https:") return false;
  return isGitHubHost(u.hostname) || u.hostname === "evil.example";
};
const realFetch = globalThis.fetch;
const fakeFetch = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
  if (!outside(url)) return realFetch(input, init);
  seen.push({ url, redirect: init?.redirect, auth: new Headers(init?.headers).get("authorization") });
  const h = routes.get(url);
  return h ? h(init) : new Response("Not Found", { status: 404 });
};
const hits = (url: string) => seen.filter((s) => s.url === url).length;
/** 目録とファイル（302 で期限つきの URL へ送る）を置いた札 */
const putRelease = (base: string, files: string[] = [ZIP, DMG, EXE]) => {
  routes.set(`${base}/kaname-bridge.json`, manifestReply);
  for (const n of files) routes.set(`${base}/${n}`, () => redirectTo(assetUrl(n)));
};

// ---------------------------------------------------------------- 1. 形の確かめ（packages/config の publicReleaseBase）
describe("K-1572 公開の置き場の形（publicReleaseBase）", () => {
  it("K1572-UT-001 決めた形 https://github.com/<持ち主>/<置き場>/releases/download/<札> は持ち主・置き場・札を返す（末尾の / 1 つは同じ）", () => {
    expect(publicReleaseBase(STAGING_BASE)).toEqual({ owner: OWNER, repo: REPO, tag: "bridge-staging" });
    expect(publicReleaseBase(`${STAGING_BASE}/`)).toEqual({ owner: OWNER, repo: REPO, tag: "bridge-staging" });
    expect(publicReleaseBase("https://github.com/a/b.c_d-e/releases/download/v1.0.6.1")).toEqual({
      owner: "a",
      repo: "b.c_d-e",
      tag: "v1.0.6.1",
    });
  });
  it("K1572-UT-002 決めた形でない外の URL・会社の置き場の URL・空は null（何でも通さない）", () => {
    const bad = [
      "",
      "http://github.com/engine-base-ci/wfe-2611/releases/download/bridge-staging",
      "https://www.github.com/engine-base-ci/wfe-2611/releases/download/bridge-staging",
      "https://api.github.com/engine-base-ci/wfe-2611/releases/download/bridge-staging",
      "https://GitHub.com/engine-base-ci/wfe-2611/releases/download/bridge-staging",
      "https://github.com.evil.example/engine-base-ci/wfe-2611/releases/download/bridge-staging",
      "https://evil.example/github.com/engine-base-ci/wfe-2611/releases/download/bridge-staging",
      "https://github.com:443/engine-base-ci/wfe-2611/releases/download/bridge-staging",
      "https://u:p@github.com/engine-base-ci/wfe-2611/releases/download/bridge-staging",
      "https://github.com/engine-base-ci/wfe-2611/releases/latest/download",
      "https://github.com/engine-base-ci/wfe-2611/releases/download",
      "https://github.com/engine-base-ci/wfe-2611/releases/download/",
      "https://github.com/engine-base-ci/wfe-2611/releases/download/bridge-staging/extra",
      "https://github.com/engine-base-ci/wfe-2611/releases/download/bridge-staging?x=1",
      "https://github.com/engine-base-ci/wfe-2611/releases/download/bridge-staging#x",
      "https://github.com/engine-base-ci/wfe-2611/releases/download/..",
      "https://github.com/engine-base-ci/../releases/download/bridge-staging",
      "https://github.com/engine-base-ci/./releases/download/bridge-staging",
      "https://github.com/engine-base-ci/wfe-2611/releases/download/%2e%2e",
      "https://github.com/-bad/wfe-2611/releases/download/bridge-staging",
      "https://github.com//wfe-2611/releases/download/bridge-staging",
      "https://github.com/engine-base-ci/wfe 2611/releases/download/bridge-staging",
      " https://github.com/engine-base-ci/wfe-2611/releases/download/bridge-staging",
      "https://github.com/engine-base-ci/wfe-2611/releases/download/bridge-staging//",
      "https://abc.storage.supabase.co/storage/v1/s3/kaname-staging/bridge",
      "http://127.0.0.1:9000/k57-bridge/rel",
    ];
    for (const b of bad) expect(publicReleaseBase(b), b).toBeNull();
  });
  it("K1572-UT-003 守り：同じ字には同じ答え・返す物は呼ぶたびに新しい（書き換えても次の答えが替わらない）", () => {
    const a = publicReleaseBase(STAGING_BASE)!;
    (a as { owner: string }).owner = "changed";
    expect(publicReleaseBase(STAGING_BASE)).toEqual({ owner: OWNER, repo: REPO, tag: "bridge-staging" });
  });
});

// ---------------------------------------------------------------- 2. provision（packages/storage の provisionBucket）
const SB = "https://abc.storage.supabase.co/storage/v1/s3";
function rig(o: { publicStatus?: number } = {}) {
  const keys: string[] = [];
  const client = {
    async send(cmd: unknown) {
      const c = cmd as { constructor: { name: string }; input: Record<string, unknown> };
      if (c.input["Key"]) keys.push(`${c.constructor.name}:${String(c.input["Key"])}`);
      return {};
    },
  };
  const presigner = {
    async presignGet(url: URL, ttl: number) {
      return `${url.toString()}?X-Amz-Signature=t&X-Amz-Expires=${ttl}`;
    },
  };
  const fetched: string[] = [];
  const fetchImpl = async (input: string | URL) => {
    const url = String(input);
    fetched.push(url);
    if (url.includes("X-Amz-Signature")) return new Response("x", { status: 200 });
    return new Response("", { status: o.publicStatus ?? 400 });
  };
  return { client, presigner, fetchImpl, keys, fetched };
}
const isPublic = (b: string) => publicReleaseBase(b) !== null;

describe("K-1572 provision:bucket は公開の置き場の形の頭を通す", () => {
  it("K1572-PV-001 頭が決めた公開の置き場の形：会社の置き場の非公開は今までどおり確かめ、0 と「公開の置き場」の行を出す", async () => {
    const r = rig({ publicStatus: 400 });
    const out: string[] = [];
    const code = await provisionBucket({
      ...r,
      endpoint: SB,
      bucket: "kaname-staging",
      releaseBase: STAGING_BASE,
      releaseIsPublic: isPublic,
      log: (s) => out.push(s),
    });
    expect(code).toBe(0);
    expect(r.keys.map((k) => k.split(":")[0])).toEqual(["PutObjectCommand", "DeleteObjectCommand"]); // 非公開の確かめは省かない
    const text = out.join("\n");
    expect(text).toContain("kaname-staging @ ");
    expect(text).toContain("・private");
    expect(text).toContain("公開の置き場");
    expect(text).toContain(`${OWNER}/${REPO}`);
    expect(text).toContain("bridge-staging");
    expect(r.fetched.some((u) => isGitHubHost(hostOf(u)))).toBe(false); // provision は GitHub を引かない
  });
  it("K1572-PV-002 頭が公開の置き場でも、会社の置き場（顧客のファイル）が公開なら 1（非公開の守りは替えない）", async () => {
    const r = rig({ publicStatus: 200 });
    const out: string[] = [];
    expect(
      await provisionBucket({
        ...r,
        endpoint: SB,
        bucket: "kaname-staging",
        releaseBase: STAGING_BASE,
        releaseIsPublic: isPublic,
        log: (s) => out.push(s),
      }),
    ).toBe(1);
    expect(out.join("\n")).toContain("置き場が公開になっています");
  });
  it("K1572-PV-003 決めた形でない外の URL は今までどおり 1。文に今の置き方と公開の置き場の形の両方が出る。確かめ用の物は置かない", async () => {
    for (const base of [
      "https://evil.example/bridge",
      "https://github.com/engine-base-ci/wfe-2611/releases/latest/download",
      "http://github.com/engine-base-ci/wfe-2611/releases/download/bridge-staging",
      `${SB}/other-bucket/bridge`,
    ]) {
      const r = rig({ publicStatus: 400 });
      const out: string[] = [];
      expect(
        await provisionBucket({
          ...r,
          endpoint: SB,
          bucket: "kaname-staging",
          releaseBase: base,
          releaseIsPublic: isPublic,
          log: (s) => out.push(s),
        }),
        base,
      ).toBe(1);
      const text = out.join("\n");
      expect(text, base).toContain("BRIDGE_RELEASE_BASE");
      expect(text, base).toContain("<STORAGE_ENDPOINT>/<STORAGE_BUCKET>/<頭>");
      expect(text, base).toContain("https://github.com/<持ち主>/<置き場>/releases/download/<札>");
      expect(r.keys, base).toEqual([]);
    }
  });
  it("K1572-PV-004 releaseIsPublic を渡さない前の呼び方：公開の置き場の形でも 1（今までの K-133 の止めのまま）", async () => {
    const r = rig({ publicStatus: 400 });
    expect(
      await provisionBucket({ ...r, endpoint: SB, bucket: "kaname-staging", releaseBase: STAGING_BASE, log: () => {} }),
    ).toBe(1);
  });
  it("K1572-PV-005 会社の置き場の下の頭・空の頭は今までどおり 0（releaseIsPublic を渡しても替わらない）", async () => {
    for (const base of [`${SB}/kaname-staging/bridge`, ""]) {
      const r = rig({ publicStatus: 400 });
      const out: string[] = [];
      expect(
        await provisionBucket({
          ...r,
          endpoint: SB,
          bucket: "kaname-staging",
          releaseBase: base,
          releaseIsPublic: isPublic,
          log: (s) => out.push(s),
        }),
        base,
      ).toBe(0);
      expect(out.join("\n"), base).not.toContain("公開の置き場");
    }
  });
});

// ---------------------------------------------------------------- 3. 302 の先を 1 回引く（bridge-release.ts の resolvePublicAsset）
describe("K-1572 公開の置き場のファイルの受け取りのリンク（resolvePublicAsset）", () => {
  const NOW = Date.UTC(2026, 11, 16, 8, 0, 0);
  const one = (reply: Response | (() => Promise<Response>)) => {
    const calls: { url: string; init: RequestInit | undefined }[] = [];
    const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(input), init });
      return typeof reply === "function" ? reply() : reply;
    }) as typeof fetch;
    return { calls, fetchImpl };
  };
  it("K1572-RS-001 302 で GitHub の期限つきの URL（se あり）：ok・url は Location のまま・期限は se。引くのは <頭>/<名前> を 1 回・redirect は manual・authorization を付けない", async () => {
    const loc = assetUrl(DMG, "2026-12-16T08:05:00Z");
    const t = one(redirectTo(loc));
    const r = await resolvePublicAsset(`${STAGING_BASE}/`, DMG, { fetchImpl: t.fetchImpl, now: () => NOW });
    expect(r).toEqual({ state: "ok", url: loc, expiresAt: new Date("2026-12-16T08:05:00Z") });
    expect(t.calls).toHaveLength(1);
    expect(t.calls[0]!.url).toBe(`${STAGING_BASE}/${DMG}`);
    expect(t.calls[0]!.init?.redirect).toBe("manual");
    expect(new Headers(t.calls[0]!.init?.headers).get("authorization")).toBeNull();
    expect(t.calls[0]!.init?.signal).toBeInstanceOf(AbortSignal);
  });
  it("K1572-RS-002 302 の先が S3 の形（X-Amz-Date・X-Amz-Expires）：期限は X-Amz-Date＋X-Amz-Expires 秒", async () => {
    const loc =
      "https://objects.githubusercontent.com/github-production-release-asset-2e65be/1/x?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Date=20261216T080000Z&X-Amz-Expires=300&X-Amz-Signature=abc";
    const t = one(redirectTo(loc));
    const r = await resolvePublicAsset(STAGING_BASE, ZIP, { fetchImpl: t.fetchImpl, now: () => NOW });
    expect(r).toEqual({ state: "ok", url: loc, expiresAt: new Date(Date.UTC(2026, 11, 16, 8, 5, 0)) });
  });
  it("K1572-RS-003 302 の先に期限の印が無い（問い合わせの字はある）：期限は呼んだ時刻＋60 秒", async () => {
    const loc = "https://release-assets.githubusercontent.com/a/b?sig=abc";
    const t = one(redirectTo(loc));
    const r = await resolvePublicAsset(STAGING_BASE, ZIP, { fetchImpl: t.fetchImpl, now: () => NOW });
    expect(r).toEqual({ state: "ok", url: loc, expiresAt: new Date(NOW + 60_000) });
  });
  it("K1572-RS-004 301・303・307・308 も 302 と同じに受ける", async () => {
    for (const status of [301, 303, 307, 308]) {
      const loc = assetUrl(ZIP);
      const t = one(redirectTo(loc, status));
      expect(
        await resolvePublicAsset(STAGING_BASE, ZIP, { fetchImpl: t.fetchImpl, now: () => NOW }),
        String(status),
      ).toMatchObject({ state: "ok", url: loc });
    }
  });
  it("K1572-RS-005 404（その札にファイルが無い）：missing（配っていない側）", async () => {
    const t = one(new Response("Not Found", { status: 404 }));
    expect(await resolvePublicAsset(STAGING_BASE, ZIP, { fetchImpl: t.fetchImpl, now: () => NOW })).toEqual({
      state: "missing",
    });
  });
  it("K1572-RS-006 5xx・403・429・200（302 でない答え）：unreachable（届かない側。配っていないと混ぜない）", async () => {
    for (const status of [500, 502, 503, 403, 429, 200]) {
      const t = one(new Response("x", { status }));
      expect(
        await resolvePublicAsset(STAGING_BASE, ZIP, { fetchImpl: t.fetchImpl, now: () => NOW }),
        String(status),
      ).toEqual({ state: "unreachable" });
    }
  });
  it("K1572-RS-007 302 の先が使えない形（Location なし・相対・http・別の host・github.com 自身・似た名前の host・問い合わせの字なし・人の名前つき）：unreachable", async () => {
    const bads: (string | null)[] = [
      null,
      "/github-production-release-asset/1/x?sig=a",
      "http://release-assets.githubusercontent.com/a?sig=a",
      "https://evil.example/a?sig=a",
      "https://github.com/login?return_to=x",
      "https://release-assets.githubusercontent.com.evil.example/a?sig=a",
      "https://githubusercontent.com/a?sig=a",
      "https://release-assets.githubusercontent.com/a",
      "https://release-assets.githubusercontent.com/a?",
      "https://u:p@release-assets.githubusercontent.com/a?sig=a",
    ];
    for (const loc of bads) {
      const t = one(loc === null ? new Response(null, { status: 302 }) : redirectTo(loc));
      expect(
        await resolvePublicAsset(STAGING_BASE, ZIP, { fetchImpl: t.fetchImpl, now: () => NOW }),
        String(loc),
      ).toEqual({ state: "unreachable" });
    }
  });
  it("K1572-RS-008 網の切れ（fetch が投げる）・遅い（上限の時間を過ぎる）：unreachable", async () => {
    const thrown = one(() => Promise.reject(new TypeError("fetch failed")));
    expect(await resolvePublicAsset(STAGING_BASE, ZIP, { fetchImpl: thrown.fetchImpl, now: () => NOW })).toEqual({
      state: "unreachable",
    });
    const slow = (async (_input: string | URL | Request, init?: RequestInit) =>
      new Promise<Response>((_ok, ng) => {
        init?.signal?.addEventListener("abort", () => ng(new DOMException("timeout", "TimeoutError")));
      })) as typeof fetch;
    const at = Date.now();
    expect(await resolvePublicAsset(STAGING_BASE, ZIP, { fetchImpl: slow, timeoutMs: 50, now: () => NOW })).toEqual({
      state: "unreachable",
    });
    expect(Date.now() - at).toBeLessThan(5_000);
  });
  it("K1572-RS-009 守り：名前が目録の名前の形でない（../・/ を含む・空・先頭が .）：GitHub を引かずに missing", async () => {
    for (const name of ["../x.dmg", "a/b.dmg", "", ".hidden", "x..dmg"]) {
      const t = one(redirectTo(assetUrl(ZIP)));
      expect(await resolvePublicAsset(STAGING_BASE, name, { fetchImpl: t.fetchImpl, now: () => NOW }), name).toEqual({
        state: "missing",
      });
      expect(t.calls, name).toHaveLength(0);
    }
  });
  it("K1572-RS-010 時間：302 の先の期限が呼んだ時刻より前（se が過去）は unreachable。呼んだ時刻のちょうど 1 秒後なら ok", async () => {
    const past = one(redirectTo(assetUrl(ZIP, "2026-12-16T07:59:59Z")));
    expect(await resolvePublicAsset(STAGING_BASE, ZIP, { fetchImpl: past.fetchImpl, now: () => NOW })).toEqual({
      state: "unreachable",
    });
    const just = one(redirectTo(assetUrl(ZIP, "2026-12-16T08:00:01Z")));
    expect(await resolvePublicAsset(STAGING_BASE, ZIP, { fetchImpl: just.fetchImpl, now: () => NOW })).toMatchObject({
      state: "ok",
      expiresAt: new Date("2026-12-16T08:00:01Z"),
    });
  });
  it("K1572-RS-011 公開の置き場の形でない頭には引かずに unreachable（関数を直に呼ばれても外の URL を引かない）", async () => {
    for (const base of ["https://evil.example/bridge", `${SB}/kaname-staging/bridge`, ""]) {
      const t = one(redirectTo(assetUrl(ZIP)));
      expect(await resolvePublicAsset(base, ZIP, { fetchImpl: t.fetchImpl, now: () => NOW }), base).toEqual({
        state: "unreachable",
      });
      expect(t.calls, base).toHaveLength(0);
    }
  });
});

// ---------------------------------------------------------------- 4. 目録の読み（releaseState の publicStore）
describe("K-1572 公開の置き場の目録の読み（releaseState）", () => {
  beforeAll(() => {
    vi.stubGlobal("fetch", fakeFetch);
  });
  afterAll(() => {
    vi.unstubAllGlobals();
  });
  it("K1572-MS-001 目録が在る：署名なしで <頭>/kaname-bridge.json を読み ok・版を返す（authorization を付けない）", async () => {
    const base = freshBase();
    putRelease(base);
    const s = await releaseState({ base, publicStore: true });
    expect(s).toMatchObject({ state: "ok", from: "base", m: { version: VERSION } });
    expect(seen.filter((x) => x.url === `${base}/kaname-bridge.json`).map((x) => x.auth)).toEqual([null]);
  });
  it("K1572-MS-002 目録が無い（404・札が無い）：none（配っていない）", async () => {
    const base = freshBase();
    expect(await releaseState({ base, publicStore: true })).toEqual({ state: "none" });
  });
  it("K1572-MS-003 目録の読みが 403・429（GitHub の上限など）：unreachable で覚えない（次の要求でもう一度読みに行く）。配っていないと混ぜない", async () => {
    for (const status of [403, 429]) {
      const base = freshBase();
      routes.set(`${base}/kaname-bridge.json`, () => new Response("rate limited", { status }));
      expect(await releaseState({ base, publicStore: true }), String(status)).toEqual({ state: "unreachable" });
      expect(await releaseState({ base, publicStore: true }), String(status)).toEqual({ state: "unreachable" });
      expect(hits(`${base}/kaname-bridge.json`), String(status)).toBe(2);
    }
  });
  it("K1572-MS-004 目録の読みが 5xx・網の切れ：unreachable", async () => {
    const b1 = freshBase();
    routes.set(`${b1}/kaname-bridge.json`, () => new Response("x", { status: 502 }));
    expect(await releaseState({ base: b1, publicStore: true })).toEqual({ state: "unreachable" });
    const b2 = freshBase();
    routes.set(`${b2}/kaname-bridge.json`, () => Promise.reject(new TypeError("fetch failed")));
    expect(await releaseState({ base: b2, publicStore: true })).toEqual({ state: "unreachable" });
  });
  it("K1572-MS-005 ok は 1 分覚える（続けて 2 回でも目録を読むのは 1 回）", async () => {
    const base = freshBase();
    putRelease(base);
    await releaseState({ base, publicStore: true });
    await releaseState({ base, publicStore: true });
    expect(hits(`${base}/kaname-bridge.json`)).toBe(1);
  });
});

// ---------------------------------------------------------------- 5. 口（PC をつなぐの画面・Bridge が呼ぶ 2 つの口）
let f: Fixture;
let T1: { tenantId: string; rootScope: string };
let signCalls = 0;
const json = async (r: Response) => (await r.json()) as Record<string, unknown> & { data?: Record<string, unknown> };
const newPerson = (o: Parameters<Fixture["person"]>[2] = {}) => f.person(T1.tenantId, T1.rootScope, o);
const get = (path: string, headers: Record<string, string>) => f.req("GET", path, { headers, ip: FIXED_IP });

describe("K-1572 口：公開の置き場から配る", () => {
  beforeAll(async () => {
    f = await makeFixture();
    T1 = await f.company("K1572 の会社");
    // 会社の置き場の署名の口：呼ばれたら数える（公開の置き場では 1 度も呼ばれない）
    f.signer.current = {
      async presignGet() {
        signCalls += 1;
        return null;
      },
    };
    vi.stubGlobal("fetch", fakeFetch);
  }, 60_000);
  afterAll(async () => {
    vi.unstubAllGlobals();
    f.signer.current = null;
    f.release.dir = "";
    f.release.base = "";
    await f?.close();
  });
  const use = (base: string) => {
    f.release.dir = "";
    f.release.base = base;
  };

  it("K1572-API-001 新しい版の口（mac・arm64）：200・released true・版・update は Universal の zip で url は 302 の先（問い合わせの字つき）。会社の置き場の署名の口は呼ばない", async () => {
    const base = freshBase();
    putRelease(base);
    use(base);
    const before = signCalls;
    const p = await newPerson();
    const r = await get("/bridge/releases/latest?os=mac&arch=arm64", p.auth);
    expect(r.status, await r.clone().text()).toBe(200);
    const d = (await json(r)).data!;
    expect(d).toMatchObject({ released: true, version: VERSION, released_at: MANIFEST.released_at });
    expect(d["update"]).toEqual({ name: ZIP, url: assetUrl(ZIP), sha256: "a".repeat(64), size: 192_000_000 });
    expect(new URL(assetUrl(ZIP)).search.length).toBeGreaterThan(1);
    expect(signCalls).toBe(before);
  });
  it("K1572-API-002 インストーラの受け取り（mac）：200 で { url: 302 の先, expires_at: se }。口は 302 で送らない（location なし）。win も同じ", async () => {
    const base = freshBase();
    putRelease(base);
    use(base);
    const p = await newPerson();
    const r = await get("/bridge/releases/mac/file", p.auth);
    expect(r.status, await r.clone().text()).toBe(200);
    expect(r.headers.get("location")).toBeNull();
    expect((await json(r)).data).toEqual({ url: assetUrl(DMG), expires_at: "2099-01-01T00:05:00.000Z" });
    const w = await get("/bridge/releases/win/file", p.auth);
    expect(w.status).toBe(200);
    expect((await json(w)).data).toEqual({ url: assetUrl(EXE), expires_at: "2099-01-01T00:05:00.000Z" });
  });
  it("K1572-API-003 名前で受け取る（目録に載った zip）：200 で 302 の先。目録に無い名前・目録そのもの・../ は GitHub を引かずに 404", async () => {
    const base = freshBase();
    putRelease(base);
    use(base);
    const p = await newPerson();
    const r = await get(`/bridge/releases/${ZIP}/file`, p.auth);
    expect(r.status).toBe(200);
    expect((await json(r)).data).toEqual({ url: assetUrl(ZIP), expires_at: "2099-01-01T00:05:00.000Z" });
    for (const name of ["Other-1.0.0.dmg", "kaname-bridge.json", "..%2F..%2Fetc%2Fpasswd"]) {
      const before = seen.length;
      const x = await get(`/bridge/releases/${name}/file`, p.auth);
      expect(x.status, name).toBe(404);
      expect(
        seen.slice(before).filter((s) => !s.url.endsWith("/kaname-bridge.json")),
        name,
      ).toEqual([]);
    }
  });
  it("K1572-API-004 目録に在るのに札にファイルが無い（GitHub が 404）：インストーラは 404 E-CONN-014（まだ配布していません）・名前は 404・新しい版は 200 released true で update null", async () => {
    const base = freshBase();
    routes.set(`${base}/kaname-bridge.json`, manifestReply);
    use(base);
    const p = await newPerson();
    const r = await get("/bridge/releases/mac/file", p.auth);
    expect(r.status).toBe(404);
    expect((await json(r))["code"]).toBe("E-CONN-014");
    expect((await get(`/bridge/releases/${ZIP}/file`, p.auth)).status).toBe(404);
    const l = await get("/bridge/releases/latest?os=mac&arch=arm64", p.auth);
    expect(l.status).toBe(200);
    expect((await json(l)).data).toMatchObject({ released: true, version: VERSION, update: null });
  });
  it("K1572-API-005 ファイルの読みが 503・302 の先が使えない形：インストーラも新しい版も 503 E-PAGE-007（読み込めませんでした）。答えに 302 の先の host を出さない", async () => {
    const p = await newPerson();
    for (const reply of [
      () => new Response("x", { status: 503 }),
      () => redirectTo("https://evil.example/steal?sig=a"),
    ]) {
      const base = freshBase();
      routes.set(`${base}/kaname-bridge.json`, manifestReply);
      for (const n of [ZIP, DMG, EXE]) routes.set(`${base}/${n}`, reply);
      use(base);
      const d = await get("/bridge/releases/mac/file", p.auth);
      expect(d.status).toBe(503);
      const body = await d.text();
      expect(JSON.parse(body)["code"]).toBe("E-PAGE-007");
      expect(body).not.toContain("evil.example");
      const l = await get("/bridge/releases/latest?os=mac&arch=arm64", p.auth);
      expect(l.status).toBe(503);
      expect((await json(l))["code"]).toBe("E-PAGE-007");
    }
  });
  it("K1572-API-006 目録が無い（札が無い・404）：新しい版は 200 { released: false }（?version= 付きは compare unknown）・インストーラは 404 E-CONN-014", async () => {
    const base = freshBase();
    use(base);
    const p = await newPerson();
    const l = await get("/bridge/releases/latest", p.auth);
    expect(l.status).toBe(200);
    expect((await json(l)).data).toEqual({ released: false });
    const v = await get("/bridge/releases/latest?version=0.261201.1000", p.auth);
    expect((await json(v)).data).toEqual({ released: false, compare: "unknown" });
    const d = await get("/bridge/releases/mac/file", p.auth);
    expect(d.status).toBe(404);
    expect((await json(d))["code"]).toBe("E-CONN-014");
  });
  it("K1572-API-007 目録の読みが 403（GitHub の上限）：新しい版は 503 E-PAGE-007。released false（まだ配布していません）に化けない", async () => {
    const base = freshBase();
    routes.set(`${base}/kaname-bridge.json`, () => new Response("rate limited", { status: 403 }));
    use(base);
    const p = await newPerson();
    const l = await get("/bridge/releases/latest?os=mac&arch=arm64", p.auth);
    expect(l.status).toBe(503);
    expect((await json(l))["code"]).toBe("E-PAGE-007");
    const d = await get("/bridge/releases/mac/file", p.auth);
    expect(d.status).toBe(503);
    expect((await json(d))["code"]).toBe("E-PAGE-007");
  });
  it("K1572-API-008 決めた形でない外の頭（似た github の URL・別の host）：目録は読めても受け取りは今までどおり 503 E-PAGE-007。ファイルの URL は引かない", async () => {
    const p = await newPerson();
    for (const base of [
      `https://github.com/${OWNER}/${REPO}/releases/latest/download/k1572-${randomUUID().slice(0, 8)}`,
      `https://evil.example/k1572-${randomUUID().slice(0, 8)}`,
    ]) {
      putRelease(base);
      use(base);
      const d = await get("/bridge/releases/mac/file", p.auth);
      expect(d.status, base).toBe(503);
      expect((await json(d))["code"], base).toBe("E-PAGE-007");
      expect(hits(`${base}/${DMG}`), base).toBe(0);
    }
  });
  it("K1572-API-009 ログインしていない：401 で GitHub のファイルを引かない", async () => {
    const base = freshBase();
    putRelease(base);
    use(base);
    const r = await f.req("GET", "/bridge/releases/mac/file", { ip: FIXED_IP });
    expect(r.status).toBe(401);
    expect(hits(`${base}/${DMG}`)).toBe(0);
  });
  it("K1572-API-010 役が合わない（取引先の人・運営の人）：403 で URL を返さず GitHub のファイルを引かない", async () => {
    const base = freshBase();
    putRelease(base);
    use(base);
    const p = await newPerson();
    for (const role of ["client", "ops"] as const) {
      const r = await get("/bridge/releases/mac/file", f.as(p, role));
      expect(r.status, role).toBe(403);
      expect(await r.text(), role).not.toContain("githubusercontent");
    }
    expect(hits(`${base}/${DMG}`)).toBe(0);
  });
  it("K1572-API-011 速さ：受け取り 1 回につき GitHub のファイルを引くのは 1 回（302 の先を覚えない）・目録は 1 分に 1 回", async () => {
    const base = freshBase();
    putRelease(base);
    use(base);
    const p = await newPerson();
    expect((await get("/bridge/releases/mac/file", p.auth)).status).toBe(200);
    expect((await get("/bridge/releases/mac/file", p.auth)).status).toBe(200);
    expect(hits(`${base}/${DMG}`)).toBe(2);
    expect(hits(`${base}/kaname-bridge.json`)).toBe(1);
    expect(seen.filter((s) => s.url === `${base}/${DMG}`).map((s) => s.redirect)).toEqual(["manual", "manual"]);
  });
  it("K1572-API-012 証跡：公開の置き場のリンクを渡しても object.sign_external の行を書かない（会社の置き場の鍵で署名していない）", async () => {
    const base = freshBase();
    putRelease(base);
    use(base);
    const p = await newPerson();
    expect((await get("/bridge/releases/mac/file", p.auth)).status).toBe(200);
    expect((await get("/bridge/releases/latest?os=mac&arch=arm64", p.auth)).status).toBe(200);
    const rows = await f.admin.query<{ n: string }>(
      "select count(*)::text as n from audit_events where actor_member_id = $1 and action = 'object.sign_external'",
      [p.id],
    );
    expect(rows.rows[0]!.n).toBe("0");
  });
});
