// K-1614「探す口：言葉の一致とベクトルの近さを合わせて答える・PC がつながらない間は言葉だけ」の試験（口・本物の DB）。
//   名前の頭の行 ID（K1614-API-…）は 11_tickets/K-1614.md の行の表と 1 対 1。決めは D-193.4・D-098.3・D-098.7・D-193.7。
// 口：GET /api/v1/search（search・K-468）。チケットの言葉の一致（番号 → 題名 → 本文だけ・K-1610）の後ろに、ベクトルの近さだけで当たった物を近い順に足す。
//   検索語のベクトルは境界（Port）embedQuery から受ける（本物は本人の PC の Bridge・K-1613）。試験は作り物を差す。
//   チケットのベクトルは DB に直に入れる（書く口は K-1613。種の入れ方は packages/db/test/search_embeddings.test.ts と同じ）。
//   答えの封筒：{ data, meta: { mode } }。mode は hybrid（言葉とベクトルの両方で探した）か lexical（言葉だけで探した）。
//   探す言葉が空（探さない）の答えは今までどおり { data: [] } だけ。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { withTenant } from "@kaname/db/context";
import {
  EMBED_WAIT_MS,
  type EmbedQuery,
  type EmbedRequest,
  type QueryEmbedding,
} from "../../../src/features/F7/search/embed-port.js";
import {
  nearSqlOf,
  nearTickets,
  VECTOR_CANDIDATES,
  VECTOR_MAX_DISTANCE,
  VECTOR_MODELS,
  VECTOR_SLOTS,
  vectorOf,
  type NearScan,
} from "../../../src/features/F7/search/vector.js";
import { searchHooks } from "../../../src/hooks/search.js";
import type { Hook } from "../../../src/contract/deps.js";
import { endpointOf } from "../../harness.js";
import { jstDay } from "../../jst-clock.js";
import {
  ids,
  makeTicket,
  makeWorld,
  outsideGroup,
  qs,
  search,
  setRow,
  setupSearch,
  type Hit,
  type Person,
  type SearchKit,
  type World,
} from "./search.harness.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const FIND = join(HERE, "..", "..", "..", "src", "mcp", "tools", "find.ts");
const OPENAPI = join(HERE, "..", "..", "..", "..", "..", "08_api", "openapi.yaml");

const MODEL = "ruri-v3-310m-int8";
const DIM = 768;
const HASH = "b".repeat(64);
/** 頭の数だけを決めた DIM 次元の並び（残りは 0） */
const vec = (head: readonly number[]): number[] => Array.from({ length: DIM }, (_, i) => head[i] ?? 0);
/** 検索語のベクトル（作り物の Port が返す） */
const Q = vec([1]);
/** Q からのコサイン距離がちょうど dist の並び */
const at = (dist: number): number[] => vec([1 - dist, Math.sqrt(1 - (1 - dist) ** 2)]);
/** Q と直交（距離 1） */
const FAR = vec([0, 0, 1]);

interface Body {
  data: Hit[];
  meta?: { mode?: string };
}
type Port = (r: EmbedRequest) => Promise<QueryEmbedding | null>;

let k: SearchKit;
let original: Hook;
const seen: EmbedRequest[] = [];
const f = () => k.f;
const world = (prefix = "EG") => makeWorld(f(), prefix);

/** 作り物の Port を差した探す口に替える（呼ばれた要求は seen に残す） */
function use(port: Port, waitMs = 1_000): void {
  const embedQuery: EmbedQuery = async (r) => {
    seen.push(r);
    return port(r);
  };
  f().hooks["search"] = searchHooks({ appPool: f().pool, embedQuery, embedWaitMs: waitMs })["search"]!;
}
const answers =
  (vector: readonly number[] | null, model = MODEL): Port =>
  async () =>
    vector ? { model, vector } : null;

/** 探す口を叩いて 200 の体を返す */
async function find(who: Person, query: string): Promise<Body> {
  const r = await search(f(), who, query);
  expect(r.status, await r.clone().text()).toBe(200);
  return (await r.json()) as Body;
}

const para = (...lines: string[]) => ({
  type: "doc",
  content: lines.map((x) => ({ type: "paragraph", content: [{ type: "text", text: x }] })),
});
/** 本文つきでチケットを 1 件作る（作る口） */
async function makeWithBody(
  w: World,
  o: { title: string; lines: string[]; by?: Person; scope?: string },
): Promise<{ id: string; number: string }> {
  const by = o.by ?? w.me;
  const r = await f().req("POST", "/tickets", {
    body: {
      scope_id: o.scope ?? w.root,
      kind_id: w.task.id,
      title: o.title,
      assignee_member_id: by.id,
      due_on: jstDay(3),
      body: { doc: para(...o.lines) },
    },
    headers: by.auth,
  });
  expect(r.status, await r.clone().text()).toBe(201);
  const d = ((await r.json()) as { data: { id: string; number: string } }).data;
  return { id: d.id, number: d.number };
}
/** チケットのベクトルの行を管理の接続で置く（会社とグループはチケットの行から）。返すのは行の id */
async function embed(ticketId: string, vector: readonly number[], chunk = 0): Promise<string> {
  const r = await f().admin.query<{ id: string }>(
    `insert into search_embeddings (tenant_id, scope_id, target_type_id, target_id, model_id, chunk_no, content_hash, embedding)
     select t.tenant_id, t.scope_id, 'tickets', t.id, $2, $3, $4, $5::vector from tickets t where t.id = $1 returning id`,
    [ticketId, MODEL, chunk, HASH, `[${vector.join(",")}]`],
  );
  expect(r.rows, "ベクトルの行が入っていない").toHaveLength(1);
  return r.rows[0]!.id;
}
async function stageOf(id: string): Promise<string> {
  return (
    await f().admin.query<{ n: string }>(
      "select s.name as n from tickets t join ticket_stages s on s.id = t.stage_id where t.id = $1",
      [id],
    )
  ).rows[0]!.n;
}
/** 段の色の鍵（K-1621：当たりの color_key はこれと同じ） */
async function stageColorOf(id: string): Promise<string> {
  return (
    await f().admin.query<{ c: string }>(
      "select s.color_key as c from tickets t join ticket_stages s on s.id = t.stage_id where t.id = $1",
      [id],
    )
  ).rows[0]!.c;
}
const excerptOf = (h: Hit): string | null => {
  const i = h.snippet.indexOf("\n");
  return i < 0 ? null : h.snippet.slice(i + 1);
};

beforeAll(async () => {
  k = await setupSearch();
  await k.ready();
  original = f().hooks["search"]!;
}, 60_000);
beforeEach(() => {
  seen.length = 0;
  use(answers(Q));
});
afterAll(async () => {
  if (k) f().hooks["search"] = original;
  await k?.f.close();
});

describe("K-1614 探す口：言葉の一致とベクトルの近さを合わせる", () => {
  it("K1614-API-001 両方で当たる：チケットは 1 件だけ（重ならない）で言葉の一致の組に入り、抜き書きも今までどおり。封筒は data と meta だけで meta.mode は hybrid。Port には送られた字・会社・人・止める印が渡る", async () => {
    const w = await world();
    const t = await makeWithBody(w, { title: "月末の作業", lines: ["請求書を作る"] });
    await embed(t.id, Q);
    const body = await find(w.me, qs("請求書"));
    expect(Object.keys(body).sort()).toEqual(["data", "meta"]);
    expect(body.meta).toEqual({ mode: "hybrid" });
    expect(ids(body.data)).toEqual([t.id]);
    expect(excerptOf(body.data[0]!)).toBe("請求書を作る");
    expect(seen).toHaveLength(1);
    expect(seen[0]!.text).toBe("請求書");
    expect(seen[0]!.tenantId).toBe(w.tenantId);
    expect(seen[0]!.memberId).toBe(w.me.id);
    expect(seen[0]!.signal).toBeInstanceOf(AbortSignal);
  });

  it("K1614-API-002 ベクトルだけで当たる：言葉では当たらないチケットが出る。1 件の鍵は 5 つのまま・snippet は「番号・段の名前」だけ（抜き書きなし）。ベクトルの行が無いチケットは出ない", async () => {
    const w = await world();
    const t = await makeWithBody(w, { title: "入金の確認", lines: ["振り込みを見る"] });
    await embed(t.id, Q);
    await makeWithBody(w, { title: "別の作業", lines: ["関係のない本文"] });
    const body = await find(w.me, qs("請求書"));
    expect(body.meta).toEqual({ mode: "hybrid" });
    expect(body.data).toEqual([
      {
        kind: "ticket",
        id: t.id,
        title: "入金の確認",
        snippet: `${t.number}・${await stageOf(t.id)}`,
        url: `/tickets/${t.id}`,
        color_key: await stageColorOf(t.id),
      },
    ]);
  });

  it("K1614-API-003 題名の一致が先：番号の一致 → 題名の一致 → 本文だけの一致 → ベクトルだけ、の順。ベクトルだけの物は一番近くて一番新しくても言葉の一致の後ろ", async () => {
    const w = await world();
    const target = await makeTicket(f(), w, { title: "ほかの題名" });
    const key = target.number.toLowerCase();
    const titleHit = await makeTicket(f(), w, { title: `${key} について` });
    const bodyHit = await makeWithBody(w, { title: "本文で当たる", lines: [`${key} を見ておく`] });
    const vecOnly = await makeWithBody(w, { title: "意味だけ近い", lines: ["言葉は違う"] });
    await embed(vecOnly.id, Q);
    await setRow(f(), "tickets", target.id, { updated_at: "2026-11-01T00:00:00Z" });
    await setRow(f(), "tickets", titleHit.id, { updated_at: "2026-11-02T00:00:00Z" });
    await setRow(f(), "tickets", bodyHit.id, { updated_at: "2026-11-03T00:00:00Z" });
    await setRow(f(), "tickets", vecOnly.id, { updated_at: "2026-11-30T00:00:00Z" });
    const body = await find(w.me, qs(target.number));
    expect(ids(body.data)).toEqual([target.id, titleHit.id, bodyHit.id, vecOnly.id]);
    expect(body.meta).toEqual({ mode: "hybrid" });
  });

  it("K1614-API-004 ベクトルだけの物の並びと境：近い順（更新の新しさでは並べない）。切れ端が何個あってもチケットは 1 件（一番近い切れ端で比べる）。境 VECTOR_MAX_DISTANCE より遠い物・直交の物は出ない", async () => {
    expect(VECTOR_MAX_DISTANCE).toBeGreaterThan(0.02);
    expect(VECTOR_MAX_DISTANCE).toBeLessThan(0.9);
    const w = await world();
    const mk = (title: string) => makeWithBody(w, { title, lines: ["言葉は違う"] });
    const second = await mk("2 番目に近い");
    const third = await mk("3 番目に近い");
    const chunks = await mk("切れ端が 2 つ");
    const outside = await mk("境の外");
    const far = await mk("直交");
    await embed(second.id, at(VECTOR_MAX_DISTANCE * 0.4));
    await embed(third.id, at(VECTOR_MAX_DISTANCE * 0.8));
    await embed(chunks.id, FAR, 0);
    await embed(chunks.id, at(VECTOR_MAX_DISTANCE * 0.1), 1);
    await embed(outside.id, at(VECTOR_MAX_DISTANCE + 0.05));
    await embed(far.id, FAR);
    await setRow(f(), "tickets", third.id, { updated_at: "2026-11-30T00:00:00Z" });
    await setRow(f(), "tickets", second.id, { updated_at: "2026-11-20T00:00:00Z" });
    await setRow(f(), "tickets", chunks.id, { updated_at: "2026-11-10T00:00:00Z" });
    const body = await find(w.me, qs("請求書"));
    expect(ids(body.data)).toEqual([chunks.id, second.id, third.id]);
  });

  it("K1614-API-005 PC がつながらない（Port が null）：200 で言葉の一致だけ・meta.mode は lexical。ベクトルだけ近いチケットは出ない。0 件でも { data: [], meta: { mode: lexical } }。Port を差さない探す口（既定）も同じ", async () => {
    const w = await world();
    const word = await makeWithBody(w, { title: "月末の作業", lines: ["請求書を作る"] });
    const vecOnly = await makeWithBody(w, { title: "入金の確認", lines: ["振り込みを見る"] });
    await embed(vecOnly.id, Q);
    use(answers(null));
    const body = await find(w.me, qs("請求書"));
    expect(body.meta).toEqual({ mode: "lexical" });
    expect(ids(body.data)).toEqual([word.id]);
    expect(seen).toHaveLength(1);
    expect(await find(w.me, qs("どこにも無い言葉"))).toEqual({ data: [], meta: { mode: "lexical" } });
    f().hooks["search"] = original;
    const plain = await find(w.me, qs("請求書"));
    expect(plain.meta).toEqual({ mode: "lexical" });
    expect(ids(plain.data)).toEqual([word.id]);
  });

  it("K1614-API-006 時間切れ：Port が返らなくても、待ちの長さ（既定 EMBED_WAIT_MS は 1.5〜2 秒）で切り上げて 200・言葉の一致だけ・meta.mode は lexical。Port の止める印が立つ。次の探すは普通に答える", async () => {
    expect(EMBED_WAIT_MS).toBeGreaterThanOrEqual(1_500);
    expect(EMBED_WAIT_MS).toBeLessThanOrEqual(2_000);
    const w = await world();
    const word = await makeWithBody(w, { title: "月末の作業", lines: ["請求書を作る"] });
    const vecOnly = await makeWithBody(w, { title: "入金の確認", lines: ["振り込みを見る"] });
    await embed(vecOnly.id, Q);
    use(() => new Promise<QueryEmbedding | null>(() => undefined), 200);
    const started = Date.now();
    const body = await find(w.me, qs("請求書"));
    const took = Date.now() - started;
    expect(took).toBeGreaterThanOrEqual(190);
    expect(took).toBeLessThan(5_000);
    expect(body.meta).toEqual({ mode: "lexical" });
    expect(ids(body.data)).toEqual([word.id]);
    expect(seen[0]!.signal.aborted).toBe(true);
    use(answers(Q));
    const again = await find(w.me, qs("請求書"));
    expect(again.meta).toEqual({ mode: "hybrid" });
    expect(ids(again.data)).toEqual([word.id, vecOnly.id]);
  });

  it("K1614-API-007 Port が落ちた・形の違う答え（次元が違う・数でない値・知らないモデル）：エラーにせず 200・言葉の一致だけ・meta.mode は lexical。ログに探す言葉と落ちた文を出さない", async () => {
    const w = await world();
    const word = await makeWithBody(w, { title: "月末の作業", lines: ["請求書を作る"] });
    const vecOnly = await makeWithBody(w, { title: "入金の確認", lines: ["振り込みを見る"] });
    await embed(vecOnly.id, Q);
    const cases: [string, Port][] = [
      [
        "投げた",
        async () => {
          throw new Error("秘密の落ちた文");
        },
      ],
      ["次元が違う", answers([1, 0, 0])],
      ["NaN", answers(vec([Number.NaN]))],
      ["無限", answers(vec([Number.POSITIVE_INFINITY]))],
      ["数でない", async () => ({ model: MODEL, vector: vec([1]).map(String) as unknown as number[] })],
      ["並びでない", async () => ({ model: MODEL, vector: "[1,0]" as unknown as number[] })],
      ["知らないモデル", answers(Q, "k1614-unknown-model")],
      ["物でない", async () => 1 as unknown as QueryEmbedding],
    ];
    const spies = (["log", "info", "warn", "error"] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation(() => undefined),
    );
    try {
      for (const [name, port] of cases) {
        use(port);
        const body = await find(w.me, qs("請求書"));
        expect(body.meta, name).toEqual({ mode: "lexical" });
        expect(ids(body.data), name).toEqual([word.id]);
      }
      const logged = spies.flatMap((s) => s.mock.calls.flat().map(String)).join("\n");
      expect(logged).not.toContain("請求書");
      expect(logged).not.toContain("秘密の落ちた文");
    } finally {
      for (const s of spies) s.mockRestore();
    }
  });

  it("K1614-API-008 行の守り：見えないチケットはベクトルでも出ない（見えないグループ・消したチケット・他の会社・他の人の取り込みの下書き・消したベクトルの行）", async () => {
    const w = await world();
    const mk = (title: string, o: { by?: Person; scope?: string } = {}) =>
      makeWithBody({ ...w, ...(o.by ? { me: o.by } : {}) }, { title, lines: ["言葉は違う"], ...o });
    const grp = await outsideGroup(f(), w);
    const acct = await f().person(w.tenantId, grp, { name: "経理の人", ticketAbility: "edit" });
    const secret = await mk("経理の件", { by: acct, scope: grp });
    const open = await mk("公開の件");
    const gone = await mk("消した件");
    const draft = await mk("下書きの件");
    const dropped = await mk("ベクトルを消した件");
    const other = await world("OT");
    const foreign = await makeWithBody(other, { title: "他社の件", lines: ["言葉は違う"] });
    for (const t of [secret, open, gone, draft, foreign]) await embed(t.id, Q);
    const droppedRow = await embed(dropped.id, Q);
    await f().admin.query("update search_embeddings set deleted_at = now() where id = $1", [droppedRow]);
    await setRow(f(), "tickets", gone.id, { deleted_at: new Date().toISOString() });
    const imp = (
      await f().admin.query<{ id: string }>(
        "insert into ticket_imports (tenant_id, uploaded_by, scope_id, source) values ($1, $2, $3, 'generic') returning id",
        [w.tenantId, w.me.id, w.root],
      )
    ).rows[0]!.id;
    await setRow(f(), "tickets", draft.id, { draft_import_id: imp });
    const viewer = await f().person(w.tenantId, w.root, { name: "見るだけの人", ticketAbility: "view" });
    const got = async (who: Person) => {
      const body = await find(who, qs("請求書"));
      expect(body.meta).toEqual({ mode: "hybrid" });
      return ids(body.data);
    };
    expect(await got(viewer)).toEqual([open.id]);
    expect(await got(w.mate)).toEqual([open.id]);
    expect(new Set(await got(w.me))).toEqual(new Set([open.id, draft.id]));
    expect(await got(acct)).toEqual([secret.id]);
    expect(await got(other.me)).toEqual([foreign.id]);
  });

  it("K1614-API-009 件数の上限：言葉で 3 件・ベクトルだけで 4 件当たると、既定（5）は言葉の 3 件の後にベクトルの近い 2 件。limit=2 は言葉の 1 件の後に一番近い 1 件（ベクトルの枠は上限 − 1 まで）。limit=1 は言葉の 1 件だけ", async () => {
    const w = await world();
    const titles: string[] = [];
    for (let i = 0; i < 3; i += 1) titles.push((await makeTicket(f(), w, { title: `見積 ${i}` })).id);
    const vectors: string[] = [];
    for (let i = 0; i < 4; i += 1) {
      const t = await makeWithBody(w, { title: `意味だけ ${i}`, lines: ["言葉は違う"] });
      await embed(t.id, at(VECTOR_MAX_DISTANCE * (0.1 + 0.2 * i)));
      vectors.push(t.id);
    }
    const all = await find(w.me, qs("見積"));
    expect(all.data).toHaveLength(5);
    expect(new Set(ids(all.data).slice(0, 3))).toEqual(new Set(titles));
    expect(ids(all.data).slice(3)).toEqual(vectors.slice(0, 2));
    const two = await find(w.me, qs("見積", "limit=2"));
    expect(two.data).toHaveLength(2);
    expect(titles).toContain(two.data[0]!.id);
    expect(two.data[1]!.id).toBe(vectors[0]);
    const one = await find(w.me, qs("見積", "limit=1"));
    expect(one.data).toHaveLength(1);
    expect(titles).toContain(one.data[0]!.id);
  });

  it("K1614-API-010 Port を呼ぶ時と字：種類にチケットが無い時は呼ばず meta.mode は lexical。探す言葉が空の時は呼ばず体は { data: [] } だけ（meta なし）。渡す字は前後の空白を取っただけの送られた字（全角・大文字のまま）", async () => {
    const w = await world();
    const t = await makeWithBody(w, { title: "入金の確認", lines: ["振り込みを見る"] });
    await embed(t.id, Q);
    const onlyDecision = await find(w.me, qs("請求書", "kinds=decision"));
    expect(onlyDecision).toEqual({ data: [], meta: { mode: "lexical" } });
    expect(seen).toHaveLength(0);
    const empty = await search(f(), w.me, "q=");
    expect(empty.status).toBe(200);
    expect(await empty.json()).toEqual({ data: [] });
    const blank = await search(f(), w.me, qs("   "));
    expect(await blank.json()).toEqual({ data: [] });
    expect(seen).toHaveLength(0);
    const body = await find(w.me, qs(" 　ＡＰＩ の件　 ", "kinds=ticket,decision"));
    expect(body.meta).toEqual({ mode: "hybrid" });
    expect(ids(body.data)).toEqual([t.id]);
    expect(seen.map((r) => r.text)).toEqual(["ＡＰＩ の件"]);
  });

  it("K1614-API-011 MCP の道具 search：structuredContent は口の体と同じで meta.mode が入る（lexical・hybrid）。字の答え（content）にも mode が出る。説明の字に、lexical は言葉の一致だけで探した結果だと書いてある", async () => {
    const w = await world();
    const word = await makeWithBody(w, { title: "月末の作業", lines: ["請求書を作る"] });
    const vecOnly = await makeWithBody(w, { title: "入金の確認", lines: ["振り込みを見る"] });
    await embed(vecOnly.id, Q);
    const tools = (
      (await import(FIND)) as {
        tools: { name: string; description: string; run: (...a: unknown[]) => Promise<unknown> }[];
      }
    ).tools;
    const tool = tools.find((x) => x.name === "search")!;
    expect(tool.description).toContain("meta.mode");
    expect(tool.description).toContain("lexical");
    expect(tool.description).toContain("言葉の一致だけ");
    const api = async (op: string, o: { query?: Record<string, string> } = {}) => {
      const e = endpointOf(op);
      const path = e.path.replace(/^\/api\/v1/, "");
      const q = new URLSearchParams(o.query ?? {}).toString();
      const r = await f().req(e.method, q ? `${path}?${q}` : path, { headers: w.me.auth });
      const text = await r.text();
      return { status: r.status, body: text ? (JSON.parse(text) as unknown) : null };
    };
    const ctx = {
      tenantId: w.tenantId,
      memberId: w.me.id,
      clientName: "Claude",
      openLink: (p: string) => `https://kaname.test${p}`,
    };
    type Result = { isError?: boolean; structuredContent?: Body; content?: { type: string; text: string }[] };
    const run = async () => (await tool.run({ q: "請求書", kinds: ["ticket"] }, api, ctx)) as Result;
    use(answers(null));
    const lexical = await run();
    expect(lexical.isError ?? false).toBe(false);
    expect(lexical.structuredContent?.meta).toEqual({ mode: "lexical" });
    expect(ids(lexical.structuredContent?.data ?? [])).toEqual([word.id]);
    expect(lexical.content?.[0]?.text ?? "").toContain('"mode":"lexical"');
    use(answers(Q));
    const hybrid = await run();
    expect(hybrid.structuredContent?.meta).toEqual({ mode: "hybrid" });
    expect(ids(hybrid.structuredContent?.data ?? [])).toEqual([word.id, vecOnly.id]);
    expect(hybrid.structuredContent).toEqual(await find(w.me, qs("請求書", "kinds=ticket")));
  });

  it("K1614-API-012 契約と決めの値：openapi の search の 200 の meta に mode（hybrid・lexical の 2 つ）がある。コードが知っているモデルは使用中のモデルの行（key と次元）と同じ", async () => {
    const yaml = readFileSync(OPENAPI, "utf8");
    const from = yaml.indexOf("  /api/v1/search:\n");
    expect(from).toBeGreaterThan(0);
    const block = yaml.slice(from, yaml.indexOf("\n  /api/v1/", from + 1));
    expect(block).toContain("operationId: search");
    expect(block).toMatch(
      /meta:\n\s+type: object\n\s+properties:\n\s+mode:\n\s+type: string\n\s+enum:\n\s+- hybrid\n\s+- lexical\n/,
    );
    const active = (
      await f().admin.query<{ key: string; dim: number }>(
        "select key, dim from embedding_models where state_id = 'active'",
      )
    ).rows;
    expect(active).toEqual([{ key: MODEL, dim: DIM }]);
    expect(VECTOR_MODELS[MODEL]).toEqual({ dim: DIM });
  });

  it("K1614-API-013 ベクトルの枠：言葉の一致だけで件数（5）が埋まっていても、意味が近い物が枠の数（VECTOR_SLOTS）だけ後ろに出る。並びは 番号 → 題名 → 本文だけ → 意味が近い物。言葉でも当たる物は言葉の組に 1 回だけ（一番近くても意味の組に出ない）。意味が近い物が枠より少なければ、空いた所は言葉の一致が使う", async () => {
    expect(VECTOR_SLOTS).toBe(2);
    const w = await world();
    const target = await makeTicket(f(), w, { title: "ほかの題名" });
    const key = target.number.toLowerCase();
    const titled: { id: string }[] = [];
    for (let i = 0; i < 3; i += 1) titled.push(await makeTicket(f(), w, { title: `${key} の題名 ${i}` }));
    const bodied: { id: string }[] = [];
    for (let i = 0; i < 3; i += 1)
      bodied.push(await makeWithBody(w, { title: `本文で当たる ${i}`, lines: [`${key} を見ておく`] }));
    // 言葉の並びを決める（更新の新しい順）：番号 → 題名 0・1・2 → 本文 0・1・2
    await setRow(f(), "tickets", target.id, { updated_at: "2026-11-01T00:00:00Z" });
    for (let i = 0; i < 3; i += 1) {
      await setRow(f(), "tickets", titled[i]!.id, { updated_at: `2026-11-2${9 - i}T00:00:00Z` });
      await setRow(f(), "tickets", bodied[i]!.id, { updated_at: `2026-11-1${9 - i}T00:00:00Z` });
    }
    const words = [target.id, ...titled.map((t) => t.id), ...bodied.map((t) => t.id)];
    // 言葉でも当たる物（題名 0）に一番近いベクトル：意味の組には出ない
    await embed(titled[0]!.id, Q);
    use(answers(null));
    expect(ids((await find(w.me, qs(target.number))).data)).toEqual(words.slice(0, 5));
    use(answers(Q));
    // 意味が近い物が無い（言葉で当たらない物にベクトルが無い）：5 件とも言葉の一致
    const none = await find(w.me, qs(target.number));
    expect(none.meta).toEqual({ mode: "hybrid" });
    expect(ids(none.data)).toEqual(words.slice(0, 5));
    const mk = (title: string) => makeWithBody(w, { title, lines: ["言葉は違う"] });
    const near1 = await mk("意味だけ 1");
    await embed(near1.id, at(VECTOR_MAX_DISTANCE * 0.5));
    // 意味が近い物が 1 件（枠より少ない）：言葉 4 件 ＋ 意味 1 件
    expect(ids((await find(w.me, qs(target.number))).data)).toEqual([...words.slice(0, 4), near1.id]);
    const near0 = await mk("意味だけ 0");
    const near2 = await mk("意味だけ 2");
    await embed(near0.id, at(VECTOR_MAX_DISTANCE * 0.2));
    await embed(near2.id, at(VECTOR_MAX_DISTANCE * 0.8));
    // 意味が近い物が 3 件（枠より多い）：言葉 3 件 ＋ 近い 2 件（3 件目は出ない）
    const body = await find(w.me, qs(target.number));
    expect(ids(body.data)).toEqual([...words.slice(0, 3), near0.id, near1.id]);
    expect(new Set(ids(body.data)).size).toBe(5);
    expect(body.data[4]!.snippet).not.toContain("\n");
  }, 60_000);

  it("K1614-API-014 近いチケットの問い合わせは HNSW の索引が効く形：内側が「索引と同じ式の <=> で order by・limit」で、model_id は部分索引の条件と同じ字。行の守りの中（会社の人の文脈）で、順に読む道と並べ替えを止めて計画を見ると、索引 search_embeddings_ruri_v3_310m_int8_hnsw を使う", async () => {
    const sql = nearSqlOf(MODEL, "index");
    expect(sql).not.toBeNull();
    const expr = `(e.embedding::vector(${DIM})) <=> $1::vector(${DIM})`;
    const inner = sql!.slice(sql!.indexOf("with cand as materialized ("), sql!.indexOf("), best as ("));
    expect(inner).toContain(`e.model_id = '${MODEL}'`);
    expect(inner).toContain("e.tenant_id = app.tenant_id()");
    expect(inner).toContain("e.deleted_at is null");
    expect(inner.trimEnd().endsWith(`order by ${expr}\n   limit $5`)).toBe(true);
    expect(nearSqlOf("k1614-unknown-model", "index")).toBeNull();
    const def = (
      await f().admin.query<{ d: string }>(
        "select indexdef as d from pg_indexes where indexname = 'search_embeddings_ruri_v3_310m_int8_hnsw'",
      )
    ).rows;
    expect(def).toHaveLength(1);
    expect(def[0]!.d).toContain("hnsw");
    expect(def[0]!.d).toContain(`(embedding)::vector(${DIM})`);
    expect(def[0]!.d).toContain("vector_cosine_ops");
    expect(def[0]!.d).toContain(MODEL);
    const w = await world();
    const t = await makeWithBody(w, { title: "入金の確認", lines: ["振り込みを見る"] });
    await embed(t.id, Q);
    const v = vectorOf({ model: MODEL, vector: Q })!;
    const plan = await withTenant(f().pool, { tenantId: w.tenantId, userId: w.me.id, role: "member" }, async (cl) => {
      await cl.query("set local enable_seqscan = off");
      await cl.query("set local enable_bitmapscan = off");
      await cl.query("set local enable_sort = off");
      const r = await cl.query<Record<string, string>>(`explain ${sql!}`, [
        v.literal,
        VECTOR_MAX_DISTANCE,
        [],
        5,
        VECTOR_CANDIDATES,
      ]);
      return r.rows.map((x) => Object.values(x)[0]).join("\n");
    });
    expect(plan).toContain("search_embeddings_ruri_v3_310m_int8_hnsw");
  });

  it("K1614-API-015 見えないチケットはベクトルの道のどちらの形（index＝索引から取る・exact＝全部比べる）でも出ない：言葉の道と同じ見える範囲（見えないグループ・消したチケット・他の会社・他の人の取り込みの下書き・消したベクトルの行）。index は索引を本当に通して確かめる（並べ替えを止めて索引の順で取らせ、同じ取引で計画に索引が出るのを見る）。近い順・境・言葉で当たった物を外す、もどちらの形でも同じ", async () => {
    const w = await world();
    const mk = (title: string, o: { by?: Person; scope?: string } = {}) =>
      makeWithBody({ ...w, ...(o.by ? { me: o.by } : {}) }, { title, lines: ["言葉は違う"], ...o });
    const grp = await outsideGroup(f(), w);
    const acct = await f().person(w.tenantId, grp, { name: "経理の人", ticketAbility: "edit" });
    const secret = await mk("経理の件", { by: acct, scope: grp });
    const open = await mk("公開の件");
    const open2 = await mk("公開の件 2");
    const outside = await mk("境の外");
    const gone = await mk("消した件");
    const draft = await mk("下書きの件");
    const dropped = await mk("ベクトルを消した件");
    const other = await world("OT");
    // 他の会社の行を、索引の最初の取り分（VECTOR_CANDIDATES）より多く、検索語と同じ向きで置く：続けて取らなければ自分の会社の行が落ちる数
    for (let i = 0; i < VECTOR_CANDIDATES + 5; i += 1) {
      const t = await makeWithBody(other, { title: `他社の件 ${i}`, lines: ["言葉は違う"] });
      await embed(t.id, Q);
    }
    for (const t of [secret, gone, draft]) await embed(t.id, Q);
    await embed(open.id, at(VECTOR_MAX_DISTANCE * 0.5));
    await embed(open2.id, FAR, 0);
    await embed(open2.id, at(VECTOR_MAX_DISTANCE * 0.2), 1);
    await embed(outside.id, at(VECTOR_MAX_DISTANCE + 0.05));
    const droppedRow = await embed(dropped.id, Q);
    await f().admin.query("update search_embeddings set deleted_at = now() where id = $1", [droppedRow]);
    await setRow(f(), "tickets", gone.id, { deleted_at: new Date().toISOString() });
    const imp = (
      await f().admin.query<{ id: string }>(
        "insert into ticket_imports (tenant_id, uploaded_by, scope_id, source) values ($1, $2, $3, 'generic') returning id",
        [w.tenantId, w.me.id, w.root],
      )
    ).rows[0]!.id;
    await setRow(f(), "tickets", draft.id, { draft_import_id: imp });
    const viewer = await f().person(w.tenantId, w.root, { name: "見るだけの人", ticketAbility: "view" });
    const v = vectorOf({ model: MODEL, vector: Q })!;
    const near = (who: Person, scan: NearScan, exclude: string[] = []) =>
      withTenant(f().pool, { tenantId: who.tenantId, userId: who.id, role: "member" }, async (cl) => {
        if (scan === "index") {
          // 止めるのは並べ替えだけ：order by … limit を並べ替えなしで出せる道は HNSW の索引だけになる。
          //   順に読む道（enable_seqscan）と bitmap は止めない（set local は取引の全部に効き、行の守りが呼ぶ関数の中の計画まで替える）。
          //   前に出た文の時間切れ（15 秒）の原因はこの設定ではなく、近い物とチケットの行の結び方（vector.ts の頭の説明・lateral で直した）
          await cl.query("set local enable_sort = off");
          const plan = await cl.query<Record<string, string>>(`explain ${nearSqlOf(MODEL, "index")!}`, [
            v.literal,
            VECTOR_MAX_DISTANCE,
            exclude,
            5,
            VECTOR_CANDIDATES,
          ]);
          expect(plan.rows.map((x) => Object.values(x)[0]).join("\n"), who.id).toContain(
            "search_embeddings_ruri_v3_310m_int8_hnsw",
          );
        }
        return (await nearTickets(cl, v, { exclude, limit: 5, scan })).map((t) => t.id);
      });
    for (const scan of ["index", "exact"] as const) {
      expect(await near(viewer, scan), scan).toEqual([open2.id, open.id]);
      expect(await near(w.mate, scan), scan).toEqual([open2.id, open.id]);
      expect(await near(w.me, scan), scan).toEqual([draft.id, open2.id, open.id]);
      expect(await near(acct, scan), scan).toEqual([secret.id]);
      expect(await near(w.me, scan, [draft.id, open2.id]), scan).toEqual([open.id]);
      expect(await near(other.me, scan), scan).toHaveLength(5);
    }
    // 口を通しても同じ（既定の形）
    const body = await find(viewer, qs("請求書"));
    expect(body.meta).toEqual({ mode: "hybrid" });
    expect(ids(body.data)).toEqual([open2.id, open.id]);
  }, 120_000);

  it("K1614-API-016 待ちの長さを替えない探す口（既定 EMBED_WAIT_MS＝1.8 秒）：Port が返らなければ、1.8 秒を過ぎた所で切り上げて 200・言葉の一致だけ・meta.mode は lexical・止める印が立つ。待ちの内に返れば hybrid", async () => {
    expect(EMBED_WAIT_MS).toBe(1_800);
    const w = await world();
    const word = await makeWithBody(w, { title: "月末の作業", lines: ["請求書を作る"] });
    const vecOnly = await makeWithBody(w, { title: "入金の確認", lines: ["振り込みを見る"] });
    await embed(vecOnly.id, Q);
    const reqs: EmbedRequest[] = [];
    const wire = (port: Port) => {
      f().hooks["search"] = searchHooks({
        appPool: f().pool,
        embedQuery: async (r) => {
          reqs.push(r);
          return port(r);
        },
      })["search"]!;
    };
    wire(() => new Promise<QueryEmbedding | null>(() => undefined));
    const started = Date.now();
    const late = await find(w.me, qs("請求書"));
    const took = Date.now() - started;
    expect(took).toBeGreaterThanOrEqual(EMBED_WAIT_MS - 50);
    expect(took).toBeLessThan(EMBED_WAIT_MS + 3_000);
    expect(late.meta).toEqual({ mode: "lexical" });
    expect(ids(late.data)).toEqual([word.id]);
    expect(reqs).toHaveLength(1);
    expect(reqs[0]!.signal.aborted).toBe(true);
    // 待ちの内（1 秒）に返る：ベクトルも使う
    wire(
      () =>
        new Promise<QueryEmbedding | null>((resolve) => setTimeout(() => resolve({ model: MODEL, vector: Q }), 1_000)),
    );
    const inTime = await find(w.me, qs("請求書"));
    expect(inTime.meta).toEqual({ mode: "hybrid" });
    expect(ids(inTime.data)).toEqual([word.id, vecOnly.id]);
    expect(reqs[1]!.signal.aborted).toBe(false);
  });
});
