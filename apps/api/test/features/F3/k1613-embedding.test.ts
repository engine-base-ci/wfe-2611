// K-1613「本人の PC（Bridge）で埋め込みを作る」の口の試験（口・本物の DB・本物の PC の印の解決）。名前の頭の行 ID（K1613-API-…）は 11_tickets/K-1613.md の表と 1 対 1。
//   口（どれも PC の印で呼ぶ）：
//     GET  /api/v1/bridge/embedding-model（getBridgeEmbeddingModel）… 使用中のモデルと配布物（目録）の受け取り先。?file= でその配布物の 1 ファイルの受け取り先
//     POST /api/v1/bridge/embeddings/take（takeEmbeddingTargets）… 埋め込みを作る元（その PC の人が見えるチケット）
//     POST /api/v1/bridge/embeddings（putTicketEmbedding）… ベクトルを書く（行の守りは元の行に従う）
//     POST /api/v1/bridge/embedding-queries/take（takeEmbeddingQueries）… 検索語の専用の取り口（前の答えを一緒に返す・今の仕事の列とは別）
//   探す口（K-1614）が使う境界：apps/api/src/features/F3/embedding/query.ts の embedQueryViaBridge（返らなければ null＝言葉の検索だけ）。
//   ベクトルの値は作り物（単位ベクトル）。本物のモデルは動かさない。時刻は眠らずに、待ちの上限を短くして確かめる。
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { ticketHooks } from "../../../src/hooks/tickets.js";
import { embeddingHooks } from "../../../src/features/F3/embedding/hooks.js";
import { resolvePublicAsset } from "../../../src/auth/bridge-release.js";
import { embedQueryViaBridge } from "../../../src/features/F3/embedding/query.js";
import { makeFixture, nextIp, type Fixture, type Person } from "../fixture.js";
import { jstDay } from "../../jst-clock.js";
import { makeWorld, outsideGroup, type World } from "../F7/search.harness.js";

type Row = Record<string, unknown>;
const MODEL = "ruri-v3-310m-int8";
const DIM = 768;
const PUBLIC_BASE = "https://github.com/engine-base/kaname-models/releases/download/ruri-v3-310m-int8";
const BUCKET_BASE = "https://storage.example.test/kaname-models";
const sha = (s: string) => createHash("sha256").update(s, "utf8").digest("hex");
const unit = (i: number, dim = DIM): number[] => Array.from({ length: dim }, (_, k) => (k === i ? 1 : 0));

let f: Fixture;
/** 配布物の置き場の頭（設定 BRIDGE_MODEL_BASE の代わり。試験が替える） */
const model = { base: "" };
/** 外の置き場の署名の口の作り物（呼ばれた名前を貯める・fail で「作れない」にする） */
const signer = { names: [] as string[], fail: false };
const objects = {
  signExternal: async (_ctx: unknown, base: string, name: string) => {
    signer.names.push(name);
    return signer.fail
      ? { status: "failed" as const, reason: "外の置き場の URL を作れません", handoff: "運営に問い合わせる" }
      : {
          status: "done" as const,
          value: { url: `${base}/${name}?sig=k1613`, expiresAt: new Date(Date.now() + 60_000) },
        };
  },
};

/** 公開の置き場（GitHub）の作り物：{頭}/{名前} を引くと 302 を返す（外へは出ない）。302 の先・状態は試験が替え、引かれた URL と redirect の指定を貯める。
 *  守りの関数は本物（auth/bridge-release.ts の resolvePublicAsset）で、中の fetch だけをこの作り物に差す */
const GH_ASSET = "https://release-assets.githubusercontent.com/github-production-release-asset/k1613";
const ghUrl = (name: string) => `${GH_ASSET}/${name}?sp=r&sig=k1613`;
const pub = {
  calls: [] as { url: string; redirect: string | undefined }[],
  status: 302,
  location: ghUrl as (name: string) => string | null,
};
const resetPub = () => {
  pub.calls = [];
  pub.status = 302;
  pub.location = ghUrl;
};
const pubFetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const url = String(input);
  pub.calls.push({ url, redirect: init?.redirect });
  const loc = pub.location(decodeURIComponent(url.slice(url.lastIndexOf("/") + 1)));
  return new Response(null, { status: pub.status, headers: loc === null ? {} : { location: loc } });
}) as typeof fetch;

/** 口が使う DB の接続を、この試験の間だけ落とせるようにする（ほかの試験の DB には触らない） */
const dbFail = { on: false };
const FAIL_TEXT = "k1613 試験の失敗";
const failing = (pool: Fixture["pool"]): Fixture["pool"] =>
  ({
    query: (...a: unknown[]) =>
      dbFail.on
        ? Promise.reject(new Error(FAIL_TEXT))
        : (pool.query as unknown as (...x: unknown[]) => Promise<unknown>)(...a),
  }) as unknown as Fixture["pool"];

const json = async (r: Response) => (await r.json()) as Row & { data?: Row };
const dev = (token: string) => ({ "x-bridge-session": token });
const connect = async (p: Person, label = "K-1613 の PC") => {
  const c = await f.req("POST", "/bridge/pairing-codes", { body: {}, headers: p.auth });
  expect(c.status, await c.clone().text()).toBe(201);
  const code = ((await json(c)).data as { code: string }).code;
  const r = await f.req("POST", "/bridge/claim", { body: { code, device_label: label }, ip: nextIp() });
  expect(r.status, await r.clone().text()).toBe(201);
  return (await json(r)).data as { device_token: string; device_id: string };
};
const getModel = (token: string | null, query = "", headers: Record<string, string> = {}) =>
  f.req("GET", `/bridge/embedding-model${query}`, { headers: token ? dev(token) : headers });
const takeTargets = (token: string, body: unknown = { model_key: MODEL }) =>
  f.req("POST", "/bridge/embeddings/take", { body, headers: dev(token) });
const put = (token: string, body: unknown) => f.req("POST", "/bridge/embeddings", { body, headers: dev(token) });
const takeQueries = (token: string, body: unknown = { model_key: MODEL, wait_sec: 0 }) =>
  f.req("POST", "/bridge/embedding-queries/take", { body, headers: dev(token) });
type Target = { ticket_id: string; content_hash: string; text: string };
const targetsOf = async (token: string) => {
  const r = await takeTargets(token);
  expect(r.status, await r.clone().text()).toBe(201);
  return (await json(r)).data as { targets: Target[]; model_ok: boolean; next_ms: number };
};
type Query = { id: string; text: string };
const queriesOf = async (token: string, body?: unknown) => {
  const r = await takeQueries(token, body);
  expect(r.status, await r.clone().text()).toBe(201);
  return (await json(r)).data as { queries: Query[]; model_ok: boolean; next_ms: number };
};
/** 配布物の名前と指紋を使用中のモデルの行に置き、終わったら必ず null に戻す（ほかの試験の「まだ空」を壊さない） */
async function withArtifact<T>(name: string | null, hash: string | null, run: () => Promise<T>): Promise<T> {
  await f.admin.query("update embedding_models set artifact_url = $2, sha256 = $3 where key = $1", [MODEL, name, hash]);
  try {
    return await run();
  } finally {
    await f.admin.query("update embedding_models set artifact_url = null, sha256 = null where key = $1", [MODEL]);
    model.base = "";
    signer.fail = false;
    resetPub();
  }
}
const para = (...lines: string[]) => ({
  type: "doc",
  content: lines.map((x) => ({ type: "paragraph", content: [{ type: "text", text: x }] })),
});
/** 本文つきでチケットを 1 件作る（作る口）。返すのは id と、DB が作る埋め込みの元の文 */
async function makeTicket(w: World, title: string, lines: string[], o: { by?: Person; scope?: string } = {}) {
  const by = o.by ?? w.me;
  const r = await f.req("POST", "/tickets", {
    body: {
      scope_id: o.scope ?? w.root,
      kind_id: w.task.id,
      title,
      assignee_member_id: by.id,
      due_on: jstDay(3),
      ...(lines.length ? { body: { doc: para(...lines) } } : {}),
    },
    headers: by.auth,
  });
  expect(r.status, await r.clone().text()).toBe(201);
  const id = ((await json(r)).data as { id: string }).id;
  const text = (await f.admin.query<{ t: string }>("select app.embedding_ticket_text($1) as t", [id])).rows[0]!.t;
  return { id, text };
}
const rowCount = async (ticketId: string) =>
  (
    await f.admin.query("select 1 from search_embeddings where target_type_id = 'tickets' and target_id = $1", [
      ticketId,
    ])
  ).rowCount;
const ctxOf = (p: Person) => ({ tenantId: p.tenantId, userId: p.id, role: "member" as const });

beforeAll(async () => {
  f = await makeFixture([
    ticketHooks,
    (pool) =>
      embeddingHooks({
        appPool: failing(pool),
        model,
        objects: objects as never,
        resolvePublic: (base, name) => resolvePublicAsset(base, name, { fetchImpl: pubFetch }),
      }),
  ]);
  for (const op of [
    "createTicket",
    "createPairingCode",
    "getBridgeEmbeddingModel",
    "takeEmbeddingTargets",
    "putTicketEmbedding",
    "takeEmbeddingQueries",
  ])
    f.limits[op] = 10_000;
}, 60_000);
afterAll(async () => {
  await f?.admin.query("update embedding_models set artifact_url = null, sha256 = null where key = $1", [MODEL]);
  await f?.close();
});

describe("K-1613 モデルの配る先（getBridgeEmbeddingModel）", () => {
  it("K1613-API-001 配布物の名前と指紋がまだ無い間：200 で key・次元を返し、artifact は null（PC は「モデルがまだ無い」として何もしない）", async () => {
    const w = await makeWorld(f, "KA");
    const d = await connect(w.me);
    model.base = PUBLIC_BASE;
    const r = await getModel(d.device_token);
    model.base = "";
    expect(r.status, await r.clone().text()).toBe(200);
    expect((await json(r)).data).toEqual({ key: MODEL, dim: DIM, artifact: null, file: null });
  });

  it("K1613-API-002 配布物が置かれた後（公開の置き場）：artifact に目録の名前・受け取り先（口が頭＋名前を 1 回引いて受けた GitHub の期限つきの先）・指紋。?file= でその 1 ファイルの受け取り先。置き場の頭が空なら artifact は null", async () => {
    const w = await makeWorld(f, "KB");
    const d = await connect(w.me);
    const hash = sha("k1613 manifest");
    await withArtifact("ruri-v3-310m-int8.json", hash, async () => {
      model.base = PUBLIC_BASE;
      resetPub();
      signer.names = [];
      const r = await getModel(d.device_token);
      expect(r.status, await r.clone().text()).toBe(200);
      expect((await json(r)).data).toEqual({
        key: MODEL,
        dim: DIM,
        artifact: { name: "ruri-v3-310m-int8.json", url: ghUrl("ruri-v3-310m-int8.json"), sha256: hash },
        file: null,
      });
      const one = await getModel(d.device_token, "?file=model_int8.onnx");
      expect(one.status, await one.clone().text()).toBe(200);
      expect(((await json(one)).data as Row)["file"]).toEqual({
        name: "model_int8.onnx",
        url: ghUrl("model_int8.onnx"),
      });
      // 口が置き場を引くのは 1 回の問い合わせに 1 回・頭＋名前・302 を追わない（redirect manual）
      expect(pub.calls).toEqual([
        { url: `${PUBLIC_BASE}/ruri-v3-310m-int8.json`, redirect: "manual" },
        { url: `${PUBLIC_BASE}/model_int8.onnx`, redirect: "manual" },
      ]);
      // 公開の置き場は会社の置き場の鍵で署名しない
      expect(signer.names).toEqual([]);
      // 置き場の頭がまだ決まっていない：配れない（artifact は null）。?file= は 404
      model.base = "";
      const none = await getModel(d.device_token);
      expect(((await json(none)).data as Row)["artifact"]).toBeNull();
      expect((await getModel(d.device_token, "?file=model_int8.onnx")).status).toBe(404);
    });
  });

  it("K1613-API-017 公開の置き場の守り（Bridge 本体の口と同じ・D-193.10）：302 の先が https の *.githubusercontent.com でない（よそのドメイン・http・名前の尻だけ似せたドメイン・問い合わせの字が無い）・先が無い・302 でない時は 503 E-PAGE-007 で、目録にも ?file= にも URL を渡さない。その札に無い（404）?file= は 404。会社の鍵で署名しない", async () => {
    const w = await makeWorld(f, "KR");
    const d = await connect(w.me);
    await withArtifact("ruri-v3-310m-int8.json", sha("m"), async () => {
      model.base = PUBLIC_BASE;
      signer.names = [];
      const refused = async (what: string) => {
        for (const query of ["", "?file=model_int8.onnx"]) {
          const before = pub.calls.length;
          const r = await getModel(d.device_token, query);
          const text = await r.clone().text();
          expect(r.status, `${what}${query}: ${text}`).toBe(503);
          expect((await json(r))["code"], `${what}${query}`).toBe("E-PAGE-007");
          // 答えのどこにも受け取り先を載せない（許していない先も、頭＋名前も）
          expect(text, `${what}${query}`).not.toContain("://");
          expect(pub.calls.length - before, `${what}${query}`).toBe(1);
        }
      };
      const bads: [string, string | null][] = [
        ["よそのドメイン", "https://evil.example/model?sp=r&sig=k1613"],
        ["http", "http://release-assets.githubusercontent.com/k1613/model?sp=r&sig=k1613"],
        ["尻だけ似せたドメイン", "https://evilgithubusercontent.com/k1613/model?sp=r&sig=k1613"],
        ["頭だけ似せたドメイン", "https://release-assets.githubusercontent.com.evil.example/model?sp=r&sig=k1613"],
        ["人の名前つき", "https://u:p@release-assets.githubusercontent.com/k1613/model?sp=r&sig=k1613"],
        ["問い合わせの字が無い", "https://release-assets.githubusercontent.com/k1613/model"],
        ["URL として読めない", "::::"],
        ["先が無い", null],
      ];
      for (const [what, loc] of bads) {
        pub.status = 302;
        pub.location = () => loc;
        await refused(what);
      }
      // 302 でない（200 で体を返す・500）：その URL を渡さない
      pub.location = ghUrl;
      for (const status of [200, 500]) {
        pub.status = status;
        await refused(`状態 ${status}`);
      }
      // その札に無い（404）：?file= は 404（配っていないファイル）。目録は行に名前が在るのに無いので 503（配っていない〔null〕と混ぜない）
      pub.status = 404;
      pub.location = () => null;
      expect((await getModel(d.device_token, "?file=model_int8.onnx")).status).toBe(404);
      const gone = await getModel(d.device_token);
      expect(gone.status).toBe(503);
      expect((await json(gone))["code"]).toBe("E-PAGE-007");
      // 許した先に戻ると渡す（守りが全部を止めているのではない）
      resetPub();
      const ok = await getModel(d.device_token, "?file=model_int8.onnx");
      expect(ok.status, await ok.clone().text()).toBe(200);
      expect((((await json(ok)).data as Row)["file"] as Row)["url"]).toBe(ghUrl("model_int8.onnx"));
      expect(signer.names).toEqual([]);
    });
  });

  it("K1613-API-018 もう受け取ってある PC（頭 x-bridge-model-sha256 に手元の目録の指紋を載せて聞く）：指紋が今のモデルの行と同じなら、置き場を引かず・署名もせず 200 で artifact.url は null（名前と指紋はそのまま）。GitHub に届かない間も 503 にしない。指紋が違う・頭が無い PC は今までどおり引く。?file= は名乗っても今までどおり引く（守りは同じ）。頭の形が違えば 422 で置き場を引かない", async () => {
    const w = await makeWorld(f, "KS");
    const d = await connect(w.me);
    const hash = sha("k1613 manifest 018");
    const ask = (held: string | null, query = "") =>
      f.req("GET", `/bridge/embedding-model${query}`, {
        headers: { ...dev(d.device_token), ...(held === null ? {} : { "x-bridge-model-sha256": held }) },
      });
    const heldAnswer = {
      key: MODEL,
      dim: DIM,
      artifact: { name: "ruri-v3-310m-int8.json", url: null, sha256: hash },
      file: null,
    };
    await withArtifact("ruri-v3-310m-int8.json", hash, async () => {
      model.base = PUBLIC_BASE;
      resetPub();
      signer.names = [];
      // 指紋が同じ（1 つだけ・ほかの指紋と一緒）：置き場を 1 回も引かない
      for (const held of [hash, `${sha("old")},${hash}`, `${sha("old")}, ${hash}`]) {
        const r = await ask(held);
        expect(r.status, await r.clone().text()).toBe(200);
        expect((await json(r)).data, held).toEqual(heldAnswer);
      }
      expect(pub.calls).toEqual([]);
      // GitHub に届かない間（500）：受け取ってある PC は 200 のまま・名乗らない PC と指紋が違う PC は 503
      pub.status = 500;
      expect((await ask(hash)).status).toBe(200);
      expect(pub.calls).toEqual([]);
      expect((await ask(null)).status).toBe(503);
      expect((await ask(sha("old"))).status).toBe(503);
      expect(pub.calls).toHaveLength(2);
      // 指紋が違う（モデルが替わった後の PC）・頭が無い：今までどおり引いて、受け取り先つきで返す
      resetPub();
      for (const held of [sha("old"), null]) {
        const r = await ask(held);
        expect(r.status, await r.clone().text()).toBe(200);
        expect(((await json(r)).data as Row)["artifact"]).toEqual({
          name: "ruri-v3-310m-int8.json",
          url: ghUrl("ruri-v3-310m-int8.json"),
          sha256: hash,
        });
      }
      expect(pub.calls).toHaveLength(2);
      // ?file= は名乗っても引く（受け取る直前にだけ呼ばれる口。302 の先の守りも同じ）
      resetPub();
      const one = await ask(hash, "?file=model_int8.onnx");
      expect(one.status, await one.clone().text()).toBe(200);
      expect(((await json(one)).data as Row)["file"]).toEqual({
        name: "model_int8.onnx",
        url: ghUrl("model_int8.onnx"),
      });
      expect(pub.calls).toEqual([{ url: `${PUBLIC_BASE}/model_int8.onnx`, redirect: "manual" }]);
      pub.location = () => "https://evil.example/model?sp=r&sig=k1613";
      expect((await ask(hash, "?file=model_int8.onnx")).status).toBe(503);
      // 頭の形が違う：422 で、置き場を引かない
      resetPub();
      const bads = [
        "abc",
        hash.toUpperCase(),
        `${hash},`,
        `${hash};${hash}`,
        Array.from({ length: 9 }, () => hash).join(","),
      ];
      for (const bad of bads) {
        const r = await ask(bad);
        expect(r.status, `${bad}: ${await r.clone().text()}`).toBe(422);
        const body = await json(r);
        expect(body["code"], bad).toBe("VALIDATION_ERROR");
        expect((body["details"] as { field: string }[])[0]!.field, bad).toBe("x-bridge-model-sha256");
      }
      expect(pub.calls).toEqual([]);
      // 会社の置き場（署名の口）でも同じ：受け取ってある PC には署名を作らない
      model.base = BUCKET_BASE;
      const bucket = await ask(hash);
      expect((await json(bucket)).data).toEqual(heldAnswer);
      expect(signer.names).toEqual([]);
      // 置き場の頭がまだ決まっていない：名乗っても「まだ配っていない」（artifact は null）
      model.base = "";
      expect(((await json(await ask(hash))).data as Row)["artifact"]).toBeNull();
    });
  });

  it("K1613-API-003 ?file= の名前は英数字と . _ - だけ：道の区切り・.. ・空は 422（欄 file）。配布物がまだ無い間の ?file= は 404", async () => {
    const w = await makeWorld(f, "KC");
    const d = await connect(w.me);
    model.base = PUBLIC_BASE;
    expect((await getModel(d.device_token, "?file=tokenizer.json")).status).toBe(404);
    await withArtifact("ruri-v3-310m-int8.json", sha("m"), async () => {
      model.base = PUBLIC_BASE;
      for (const bad of ["..%2Fsecret", "a%2Fb", "..", ".hidden", "a%20b", ""]) {
        const r = await getModel(d.device_token, `?file=${bad}`);
        expect(r.status, bad).toBe(422);
        expect(JSON.stringify(await json(r)), bad).toContain('"file"');
      }
    });
  });

  it("K1613-API-004 会社の置き場（公開の形でない頭）：置き場の仕組みが作った期限つきの URL を渡す。作れなければ 503 E-PAGE-007（配っていない〔null〕と混ぜない）", async () => {
    const w = await makeWorld(f, "KD");
    const d = await connect(w.me);
    await withArtifact("ruri-v3-310m-int8.json", sha("m"), async () => {
      model.base = BUCKET_BASE;
      signer.names = [];
      const r = await getModel(d.device_token);
      expect(r.status, await r.clone().text()).toBe(200);
      expect((((await json(r)).data as Row)["artifact"] as Row)["url"]).toBe(
        `${BUCKET_BASE}/ruri-v3-310m-int8.json?sig=k1613`,
      );
      expect(signer.names).toEqual(["ruri-v3-310m-int8.json"]);
      signer.fail = true;
      const down = await getModel(d.device_token);
      expect(down.status).toBe(503);
      expect((await json(down))["code"]).toBe("E-PAGE-007");
    });
  });

  it("K1613-API-005 PC の印でなければ呼べない：印なしは 401・画面のログインは 403・外した PC の印は 401（4 つの口とも）", async () => {
    const w = await makeWorld(f, "KE");
    const d = await connect(w.me);
    expect((await getModel(null)).status).toBe(401);
    expect((await getModel(null, "", w.me.auth)).status).toBe(403);
    for (const [path, body] of [
      ["/bridge/embeddings/take", { model_key: MODEL }],
      ["/bridge/embeddings", { ticket_id: w.task.id, model_key: MODEL, content_hash: sha("x"), vectors: [unit(0)] }],
      ["/bridge/embedding-queries/take", { model_key: MODEL, wait_sec: 0 }],
    ] as const) {
      expect((await f.req("POST", path, { body })).status, path).toBe(401);
      expect((await f.req("POST", path, { body, headers: w.me.auth })).status, path).toBe(403);
    }
    await f.admin.query("update sessions set revoked_at = now() where id = $1", [d.device_id]);
    expect((await getModel(d.device_token)).status).toBe(401);
    expect((await takeTargets(d.device_token)).status).toBe(401);
    expect((await takeQueries(d.device_token)).status).toBe(401);
    expect(
      (
        await put(d.device_token, {
          ticket_id: w.task.id,
          model_key: MODEL,
          content_hash: sha("x"),
          vectors: [unit(0)],
        })
      ).status,
    ).toBe(401);
  });
});

describe("K-1613 チケットの埋め込みを作って書く（takeEmbeddingTargets・putTicketEmbedding）", () => {
  it("K1613-API-006 その PC の人が見えるチケットを、文と指紋つきで受け取り、ベクトルを書ける。書いた後は受け取る元に出ない。本文を直すとまた出る", async () => {
    const w = await makeWorld(f, "KF");
    const d = await connect(w.me);
    const t = await makeTicket(w, "K1613 見積を出す", ["取引先に金額を伝える"]);
    expect(t.text).toContain("K1613 見積を出す");
    expect(t.text).toContain("取引先に金額を伝える");
    const got = await targetsOf(d.device_token);
    expect(got.model_ok).toBe(true);
    const mine = got.targets.find((x) => x.ticket_id === t.id)!;
    expect(mine).toEqual({ ticket_id: t.id, text: t.text, content_hash: sha(t.text) });
    const r = await put(d.device_token, {
      ticket_id: t.id,
      model_key: MODEL,
      content_hash: mine.content_hash,
      vectors: [unit(0), unit(1)],
    });
    expect(r.status, await r.clone().text()).toBe(201);
    expect((await json(r)).data).toEqual({ state: "written" });
    expect(await rowCount(t.id)).toBe(2);
    expect((await targetsOf(d.device_token)).targets.find((x) => x.ticket_id === t.id)).toBeUndefined();
    // 題名を直すと、新しい指紋でまた出る
    await f.admin.query("update tickets set title = 'K1613 見積を出し直す' where id = $1", [t.id]);
    // 前の中身のベクトルは、中身が変わった時に消える（古い中身で当たらない・K1613-DB-015）
    expect(await rowCount(t.id)).toBe(0);
    const again = (await targetsOf(d.device_token)).targets.find((x) => x.ticket_id === t.id)!;
    expect(again.content_hash).not.toBe(mine.content_hash);
    expect(again.text).toContain("K1613 見積を出し直す");
  });

  it("K1613-API-007 行の守り：グループの外の人の PC・別の会社の人の PC には渡さず、書こうとしても 404 で 1 行も書かない", async () => {
    const w = await makeWorld(f, "KG");
    const outside = await outsideGroup(f, w, "経理", "KGK");
    const stranger = await f.person(w.tenantId, outside, { name: "外の人", ticketAbility: null });
    const elsewhere = await makeWorld(f, "KH");
    const t = await makeTicket(w, "K1613 守りのチケット", ["見えない人には渡さない"]);
    for (const who of [stranger, elsewhere.me]) {
      const d = await connect(who);
      expect((await targetsOf(d.device_token)).targets.find((x) => x.ticket_id === t.id)).toBeUndefined();
      const r = await put(d.device_token, {
        ticket_id: t.id,
        model_key: MODEL,
        content_hash: sha(t.text),
        vectors: [unit(0)],
      });
      expect(r.status, await r.clone().text()).toBe(404);
      expect((await json(r))["code"]).toBe("NOT_FOUND");
    }
    expect(await rowCount(t.id)).toBe(0);
    // 無いチケットも同じ 404（在るかを漏らさない）
    const d = await connect(w.me);
    const none = await put(d.device_token, {
      ticket_id: "00000000-0000-4000-8000-000000001613",
      model_key: MODEL,
      content_hash: sha("x"),
      vectors: [unit(0)],
    });
    expect(none.status).toBe(404);
  });

  it("K1613-API-008 作っている間に中身が変わった：201 state stale で書かない。使用中でないモデル：state model（受け取る元は空・model_ok false）", async () => {
    const w = await makeWorld(f, "KI");
    const d = await connect(w.me);
    const t = await makeTicket(w, "K1613 途中で直す", []);
    await f.admin.query("update tickets set title = 'K1613 直した後' where id = $1", [t.id]);
    const stale = await put(d.device_token, {
      ticket_id: t.id,
      model_key: MODEL,
      content_hash: sha(t.text),
      vectors: [unit(0)],
    });
    expect(stale.status, await stale.clone().text()).toBe(201);
    expect((await json(stale)).data).toEqual({ state: "stale" });
    const wrong = await put(d.device_token, {
      ticket_id: t.id,
      model_key: "k1613-none",
      content_hash: sha("K1613 直した後"),
      vectors: [unit(0)],
    });
    expect((await json(wrong)).data).toEqual({ state: "model" });
    expect(await rowCount(t.id)).toBe(0);
    const r = await takeTargets(d.device_token, { model_key: "k1613-none" });
    expect(r.status).toBe(201);
    expect((await json(r)).data).toMatchObject({ targets: [], model_ok: false });
  });

  it("K1613-API-009 形の誤りは 422 で何も書かない：次元がモデルと違う・数でない・空の並び・65 個・指紋が 16 進 64 字でない・欄が無い・知らない欄", async () => {
    const w = await makeWorld(f, "KJ");
    const d = await connect(w.me);
    const t = await makeTicket(w, "K1613 形の誤り", []);
    const ok = { ticket_id: t.id, model_key: MODEL, content_hash: sha(t.text), vectors: [unit(0)] };
    const bads: [string, Row][] = [
      ["次元", { ...ok, vectors: [unit(0, 4)] }],
      ["数でない", { ...ok, vectors: [["a", "b"]] }],
      ["並びの並びでない", { ...ok, vectors: [1, 2, 3] }],
      ["空", { ...ok, vectors: [] }],
      ["65 個", { ...ok, vectors: Array.from({ length: 65 }, () => [1]) }],
      ["指紋", { ...ok, content_hash: "abc" }],
      ["ticket_id が無い", { model_key: MODEL, content_hash: ok.content_hash, vectors: ok.vectors }],
      ["model_key が無い", { ticket_id: t.id, content_hash: ok.content_hash, vectors: ok.vectors }],
      ["知らない欄", { ...ok, tenant_id: w.tenantId }],
    ];
    for (const [name, body] of bads) {
      const r = await put(d.device_token, body);
      expect(r.status, `${name}: ${await r.clone().text()}`).toBe(422);
    }
    expect(await rowCount(t.id)).toBe(0);
    const bad = await takeTargets(d.device_token, {});
    expect(bad.status).toBe(422);
  });
});

describe("K-1613 検索語の専用の取り口（takeEmbeddingQueries・embedQueryViaBridge）", () => {
  it("K1613-API-010 本人の PC が待っていない間：探す側はすぐ null（言葉の検索だけ）。待ち（1 秒）を使い切らない", async () => {
    const w = await makeWorld(f, "KK");
    const t0 = Date.now();
    expect(await embedQueryViaBridge(f.pool, ctxOf(w.me), "見積の出し方", { timeoutMs: 1_000 })).toBeNull();
    expect(Date.now() - t0).toBeLessThan(900);
  });

  it("K1613-API-011 PC が取り口を待っている：探す側が置いた検索語を PC が受け取り、次の問い合わせで返したベクトルが探す側に届く（数の並び 768 個とモデルの key）", async () => {
    const w = await makeWorld(f, "KL");
    const d = await connect(w.me);
    const first = await queriesOf(d.device_token);
    expect(first).toMatchObject({ queries: [], model_ok: true });
    const asked = embedQueryViaBridge(f.pool, ctxOf(w.me), "去年揉めた取引先", { timeoutMs: 5_000, pollMs: 50 });
    // 待ち受け（3 秒まで）の間に検索語が入ると、すぐ返る
    const t0 = Date.now();
    const got = await queriesOf(d.device_token, { model_key: MODEL, wait_sec: 3 });
    expect(Date.now() - t0).toBeLessThan(2_500);
    expect(got.queries).toHaveLength(1);
    expect(got.queries[0]!.text).toBe("去年揉めた取引先");
    const back = await queriesOf(d.device_token, {
      model_key: MODEL,
      wait_sec: 0,
      results: [{ id: got.queries[0]!.id, vector: unit(5) }],
    });
    expect(back.queries).toEqual([]);
    const v = await asked;
    expect(v).not.toBeNull();
    expect(v!.model).toBe(MODEL);
    expect(v!.vector).toHaveLength(DIM);
    expect(v!.vector[5]).toBe(1);
    // 検索語は残らない
    expect((await f.admin.query("select 1 from app.embedding_queries where member_id = $1", [w.me.id])).rowCount).toBe(
      0,
    );
  });

  it("K1613-API-012 時間切れ：PC が待っていても答えが返らなければ、探す側は上限（0.3 秒）で null。PC が「作れなかった」（vector null）と返した時も null", async () => {
    const w = await makeWorld(f, "KM");
    const d = await connect(w.me);
    await queriesOf(d.device_token);
    const t0 = Date.now();
    expect(await embedQueryViaBridge(f.pool, ctxOf(w.me), "返らない問い", { timeoutMs: 300, pollMs: 50 })).toBeNull();
    const took = Date.now() - t0;
    expect(took).toBeGreaterThanOrEqual(280);
    expect(took).toBeLessThan(1_500);
    const asked = embedQueryViaBridge(f.pool, ctxOf(w.me), "作れない問い", { timeoutMs: 5_000, pollMs: 50 });
    // 「作れない問い」が置かれてから取りに行く。置かれる前に取りに行くと、前の「返らない問い」（待ちのまま残っている）だけで
    // 取り口がすぐ返り、「作れない問い」はその回に載らない（置くのは別の接続なので、先に置かれる順は決まっていない）
    const placed = async () =>
      (
        await f.admin.query(
          "select 1 from app.embedding_queries where member_id = $1 and query_text = '作れない問い' and state = 'waiting'",
          [w.me.id],
        )
      ).rowCount === 1;
    for (const until = Date.now() + 3_000; !(await placed()) && Date.now() < until;)
      await new Promise((r) => setTimeout(r, 20));
    expect(await placed()).toBe(true);
    // 前の「返らない問い」も一緒に来る（10 秒の内）。どちらにも「作れなかった」と返す
    const got = await queriesOf(d.device_token, { model_key: MODEL, wait_sec: 3 });
    expect(got.queries.map((x) => x.text).sort()).toEqual(["作れない問い", "返らない問い"].sort());
    await queriesOf(d.device_token, {
      model_key: MODEL,
      wait_sec: 0,
      results: got.queries.map((x) => ({ id: x.id, vector: null })),
    });
    expect(await asked).toBeNull();
  });

  it("K1613-API-013 ほかの人の検索語は受け取れない・ほかの PC の答えは受けない（聞いた本人には届かず、上限で null）", async () => {
    const w = await makeWorld(f, "KN");
    const mine = await connect(w.me);
    const theirs = await connect(w.mate);
    await queriesOf(mine.device_token);
    await queriesOf(theirs.device_token);
    const asked = embedQueryViaBridge(f.pool, ctxOf(w.me), "本人だけの問い", { timeoutMs: 1_200, pollMs: 50 });
    // 問いが置かれた事を DB で見てから取りに行く（置くのは別の接続。決まった時間だけ待つ形だと、置かれる前に取りに行く回がある）
    const placed = async () =>
      (
        await f.admin.query(
          "select 1 from app.embedding_queries where member_id = $1 and query_text = '本人だけの問い' and state = 'waiting'",
          [w.me.id],
        )
      ).rowCount === 1;
    for (const until = Date.now() + 1_000; !(await placed()) && Date.now() < until;)
      await new Promise((r) => setTimeout(r, 20));
    expect(await placed()).toBe(true);
    expect((await queriesOf(theirs.device_token)).queries).toEqual([]);
    const got = await queriesOf(mine.device_token);
    expect(got.queries).toHaveLength(1);
    // 山田の PC が、高本の問いの id で答えを返しても受けない
    await queriesOf(theirs.device_token, {
      model_key: MODEL,
      wait_sec: 0,
      results: [{ id: got.queries[0]!.id, vector: unit(1) }],
    });
    expect(await asked).toBeNull();
  });

  it("K1613-API-014 形の誤りは 422：model_key が無い・results が並びでない・17 個以上・id が uuid でない・vector が数の並びでも null でもない", async () => {
    const w = await makeWorld(f, "KO");
    const d = await connect(w.me);
    const id = "00000000-0000-4000-8000-000000001613";
    const bads: [string, unknown][] = [
      ["model_key が無い", { wait_sec: 0 }],
      ["results が並びでない", { model_key: MODEL, results: { id } }],
      ["17 個", { model_key: MODEL, results: Array.from({ length: 17 }, () => ({ id, vector: null })) }],
      ["id", { model_key: MODEL, results: [{ id: "x", vector: null }] }],
      ["vector", { model_key: MODEL, results: [{ id, vector: "abc" }] }],
      ["知らない欄", { model_key: MODEL, session: "x" }],
    ];
    for (const [name, body] of bads) {
      const r = await takeQueries(d.device_token, body);
      expect(r.status, `${name}: ${await r.clone().text()}`).toBe(422);
    }
    // 知らない id の答えは黙って捨てる（もう時間切れで消えた問い）。口は落ちない
    const r = await takeQueries(d.device_token, { model_key: MODEL, wait_sec: 0, results: [{ id, vector: unit(0) }] });
    expect(r.status, await r.clone().text()).toBe(201);
  });
});

describe("K-1613 口の上限と、DB に届かない時", () => {
  it("K1613-API-015 上限：4 つの口とも、同じ人の PC が 1 分の上限を超えた回は 429・retry_after_sec は 1〜60 の整数（上限を 2 に下げて確かめる）", async () => {
    const w = await makeWorld(f, "KP");
    const d = await connect(w.me);
    const calls: [string, () => Promise<Response>][] = [
      ["getBridgeEmbeddingModel", () => getModel(d.device_token)],
      ["takeEmbeddingTargets", () => takeTargets(d.device_token)],
      [
        "putTicketEmbedding",
        () =>
          put(d.device_token, {
            ticket_id: "00000000-0000-4000-8000-000000001613",
            model_key: MODEL,
            content_hash: sha("x"),
            vectors: [unit(0)],
          }),
      ],
      ["takeEmbeddingQueries", () => takeQueries(d.device_token)],
    ];
    for (const [op, call] of calls) {
      f.limits[op] = 2;
      try {
        expect((await call()).status, op).not.toBe(429);
        expect((await call()).status, op).not.toBe(429);
        const r = await call();
        expect(r.status, op).toBe(429);
        const sec = (await json(r))["retry_after_sec"];
        expect(Number.isInteger(sec), op).toBe(true);
        expect(sec as number).toBeGreaterThanOrEqual(1);
        expect(sec as number).toBeLessThanOrEqual(60);
      } finally {
        f.limits[op] = 10_000;
      }
    }
  });

  it("K1613-API-016 失敗：DB に読み書きできない：4 つの口とも 503・E-PAGE-003。DB の文・PC の印・ベクトルを答えにもログにも出さず、1 行も書かない", async () => {
    const w = await makeWorld(f, "KQ");
    const d = await connect(w.me);
    const t = await makeTicket(w, "K1613 落ちた時", []);
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    dbFail.on = true;
    try {
      const rs = [
        await getModel(d.device_token),
        await takeTargets(d.device_token),
        await put(d.device_token, {
          ticket_id: t.id,
          model_key: MODEL,
          content_hash: sha(t.text),
          vectors: [unit(0)],
        }),
        await takeQueries(d.device_token),
      ];
      for (const r of rs) {
        expect(r.status).toBe(503);
        const text = await r.text();
        expect(text).not.toContain(FAIL_TEXT);
        expect((JSON.parse(text) as Row)["code"]).toBe("E-PAGE-003");
      }
      const logs = spy.mock.calls.map((c) => c.map(String).join(" ")).join("\n");
      expect(logs).not.toContain(FAIL_TEXT);
      expect(logs).not.toContain(d.device_token);
    } finally {
      dbFail.on = false;
      spy.mockRestore();
    }
    expect(await rowCount(t.id)).toBe(0);
  });
});
