// K-1614「探す口：言葉の一致とベクトルの近さを合わせる」の、DB も口も使わない所の試験（純な関数と境界の待ち）。
//   名前の頭の行 ID（K1614-UT-…）は 11_tickets/K-1614.md の行の表と 1 対 1。決めは D-193.4・D-098.5・D-193.7。
//   見ること：検索語のベクトルの形の確かめ（境界で入力を検証）／境界（Port）の待ち・落ちた時の倒れ方／使用中のモデルかの確かめ。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import type pg from "pg";
import { afterEach, describe, expect, it, vi } from "vitest";
import { embedWithin, type EmbedRequest, type QueryEmbedding } from "../../../src/features/F7/search/embed-port.js";
import { activeVector, vectorOf, VECTOR_MODELS } from "../../../src/features/F7/search/vector.js";

const MODEL = "ruri-v3-310m-int8";
const DIM = 768;
const vec = (head: readonly number[]): number[] => Array.from({ length: DIM }, (_, i) => head[i] ?? 0);
const WHO = { text: "請求書", tenantId: "t-1", memberId: "m-1" };

/** 問い合わせの答えだけを決めた作り物の接続（呼ばれた文と値を残す） */
function fakeClient(rows: unknown[]): { cl: pg.PoolClient; calls: { sql: string; params: unknown[] }[] } {
  const calls: { sql: string; params: unknown[] }[] = [];
  const cl = {
    query: async (sql: string, params: unknown[] = []) => {
      calls.push({ sql, params });
      return { rows };
    },
  } as unknown as pg.PoolClient;
  return { cl, calls };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("K-1614 検索語のベクトルの形の確かめ（vectorOf）", () => {
  it("K1614-UT-001 知っているモデルで次元が合い、全部が有限の数なら、モデル・次元・SQL に渡す字（[a,b,…]）を返す。知っているモデルは ruri-v3-310m-int8（768 次元）", () => {
    expect(Object.keys(VECTOR_MODELS)).toEqual([MODEL]);
    expect(VECTOR_MODELS[MODEL]).toEqual({ dim: DIM });
    const v = vectorOf({ model: MODEL, vector: vec([0.5, -0.25]) });
    expect(v).not.toBeNull();
    expect(v!.model).toBe(MODEL);
    expect(v!.dim).toBe(DIM);
    expect(v!.literal.startsWith("[0.5,-0.25,0,")).toBe(true);
    expect(v!.literal.endsWith(",0]")).toBe(true);
    expect(v!.literal.split(",")).toHaveLength(DIM);
  });

  it("K1614-UT-002 形の違う答えは null（投げない）：知らないモデル・次元が違う・NaN・無限・数でない値・並びでない・物でない・null", () => {
    const bad: unknown[] = [
      { model: "other-model", vector: vec([1]) },
      { model: MODEL, vector: [1, 0, 0] },
      { model: MODEL, vector: vec([Number.NaN]) },
      { model: MODEL, vector: vec([Number.NEGATIVE_INFINITY]) },
      { model: MODEL, vector: vec([1]).map(String) },
      { model: MODEL, vector: "[1,0]" },
      { model: 1, vector: vec([1]) },
      { vector: vec([1]) },
      "ruri",
      1,
      null,
      undefined,
    ];
    for (const b of bad) expect(vectorOf(b as QueryEmbedding), JSON.stringify(b)?.slice(0, 60)).toBeNull();
  });
});

describe("K-1614 境界（Port）の待ち（embedWithin）", () => {
  it("K1614-UT-003 Port が答えたらその答え・null なら null。Port に渡すのは字・会社・人・止める印。Port が無ければ呼ばずに null", async () => {
    const seen: EmbedRequest[] = [];
    const answer: QueryEmbedding = { model: MODEL, vector: vec([1]) };
    const got = await embedWithin(
      async (r) => {
        seen.push(r);
        return answer;
      },
      WHO,
      500,
    );
    expect(got).toBe(answer);
    expect(seen).toHaveLength(1);
    expect({ text: seen[0]!.text, tenantId: seen[0]!.tenantId, memberId: seen[0]!.memberId }).toEqual(WHO);
    expect(seen[0]!.signal.aborted).toBe(false);
    expect(await embedWithin(async () => null, WHO, 500)).toBeNull();
    expect(await embedWithin(undefined, WHO, 500)).toBeNull();
  });

  it("K1614-UT-004 待ちの長さで返らなければ null にして、Port の止める印を立てる。Port が投げても null（投げ直さない）。ログに探す言葉と落ちた文を出さない", async () => {
    const spies = (["log", "info", "warn", "error"] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation(() => undefined),
    );
    let signal: AbortSignal | null = null;
    const started = Date.now();
    const late = await embedWithin(
      (r) => {
        signal = r.signal;
        return new Promise<QueryEmbedding | null>(() => undefined);
      },
      WHO,
      100,
    );
    const took = Date.now() - started;
    expect(late).toBeNull();
    expect(took).toBeGreaterThanOrEqual(90);
    expect(took).toBeLessThan(3_000);
    expect(signal!.aborted).toBe(true);
    const thrown = await embedWithin(
      async () => {
        throw new Error("秘密の落ちた文");
      },
      WHO,
      500,
    );
    expect(thrown).toBeNull();
    const sync = await embedWithin(
      () => {
        throw new Error("秘密の落ちた文");
      },
      WHO,
      500,
    );
    expect(sync).toBeNull();
    const logged = spies.flatMap((s) => s.mock.calls.flat().map(String)).join("\n");
    expect(logged).not.toContain(WHO.text);
    expect(logged).not.toContain("秘密の落ちた文");
  });
});

describe("K-1614 使用中のモデルかの確かめ（activeVector）", () => {
  it("K1614-UT-005 モデルの行が使用中（active）で次元が同じ時だけベクトルを使う。行が無い（使用中でない・作り直し中・退役）時は null。問い合わせは値をパラメータで渡す。形の違う答えは DB に聞かずに null", async () => {
    const good: QueryEmbedding = { model: MODEL, vector: vec([1]) };
    const on = fakeClient([{ ok: true }]);
    const v = await activeVector(on.cl, good);
    expect(v?.model).toBe(MODEL);
    expect(on.calls).toHaveLength(1);
    expect(on.calls[0]!.sql).toContain("embedding_models");
    expect(on.calls[0]!.sql).toContain("active");
    expect(on.calls[0]!.sql).not.toContain(MODEL);
    expect(on.calls[0]!.params).toEqual([MODEL, DIM]);
    const off = fakeClient([]);
    expect(await activeVector(off.cl, good)).toBeNull();
    expect(off.calls).toHaveLength(1);
    const never = fakeClient([{ ok: true }]);
    expect(await activeVector(never.cl, { model: MODEL, vector: [1] })).toBeNull();
    expect(never.calls).toHaveLength(0);
  });
});
