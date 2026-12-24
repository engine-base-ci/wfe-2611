// K-1613 のうち、埋め込みの実行の部品（apps/bridge/src/embed/engine.ts）と、文の切り方（text.ts）の試験。
//   行 ID（K1613-BRG-02x・03x）は 11_tickets/K-1613.md の表の行と 1 対 1。実行の部品（onnxruntime-node・WASM）は境界 Backend の作り物に差し替える。
//   本物のモデルは動かさない（CI に 317 MB を置かない）。本物で動くかは実機の確かめで見る。
import { describe, expect, it } from "vitest";
import { UNSUPPORTED_TEXT, createEngine, type Backend } from "../src/embed/engine";
import { CHUNKS_MAX, CHUNK_CHARS, DOC_PREFIX, QUERY_PREFIX, chunks, forDocument, forQuery } from "../src/embed/text";

const DIM = 4;
const MODEL = { dir: "/tmp/k1613-none", key: "ruri-v3-310m-int8", dtype: "q8" };
const vec = (seed: number): number[] => [seed, 0, 0, 1];
interface Fake extends Backend {
  loads: number;
  runs: string[][];
}
/** 作り物の実行の部品。load・run で落とす・形の違う答えを返す、を選べる */
function fake(
  name: "native" | "wasm",
  o: { loadFails?: boolean; out?: (texts: string[]) => number[][]; failFromRun?: number } = {},
): Fake {
  const b: Fake = {
    name,
    loads: 0,
    runs: [],
    load: async () => {
      b.loads += 1;
      if (o.loadFails) throw new Error(`${name} を読み込めない`);
      return async (texts: string[]) => {
        b.runs.push(texts);
        if (o.failFromRun !== undefined && b.runs.length >= o.failFromRun) throw new Error(`${name} が途中で落ちた`);
        return o.out ? o.out(texts) : texts.map((_, i) => vec(name === "native" ? i + 1 : i + 101));
      };
    },
  };
  return b;
}
const engine = (backends: Backend[], notes: string[] = []) =>
  createEngine({ backends, dim: DIM, model: MODEL, onNote: (t) => notes.push(t) });

describe("K-1613 埋め込みの実行の部品（Bridge）", () => {
  it("K1613-BRG-020 重い読み込みは遅らせる：作っただけでは読み込まず、最初の 1 回で読み、次からは読み直さない", async () => {
    const native = fake("native");
    const e = engine([native, fake("wasm")]);
    expect(native.loads).toBe(0);
    expect(e.state()).toEqual({ state: "idle" });
    expect(await e.embed(["a", "b"])).toEqual([vec(1), vec(2)]);
    expect(await e.embed(["c"])).toEqual([vec(1)]);
    expect(native.loads).toBe(1);
    expect(e.state()).toEqual({ state: "ready", backend: "native" });
  });

  it("K1613-BRG-021 onnxruntime-node が読み込めない：WASM に倒して答える（記録を 1 行残す）", async () => {
    const native = fake("native", { loadFails: true });
    const wasm = fake("wasm");
    const notes: string[] = [];
    const e = engine([native, wasm], notes);
    expect(await e.embed(["a"])).toEqual([vec(101)]);
    expect(e.state()).toEqual({ state: "ready", backend: "wasm" });
    expect(native.loads).toBe(1);
    expect(notes.join("\n")).toContain("native");
    // 落ちた部品は読み直さない
    await e.embed(["b"]);
    expect(native.loads).toBe(1);
    expect(wasm.loads).toBe(1);
  });

  it("K1613-BRG-022 読み込めても答えの形が違う（次元が違う・数でない・個数が違う）：その部品は使わず WASM に倒す", async () => {
    for (const out of [
      (t: string[]) => t.map(() => [1, 2]),
      (t: string[]) => t.map(() => [Number.NaN, 0, 0, 1]),
      () => [] as number[][],
    ]) {
      const e = engine([fake("native", { out }), fake("wasm")]);
      expect(await e.embed(["a"])).toEqual([vec(101)]);
      expect(e.state()).toEqual({ state: "ready", backend: "wasm" });
    }
  });

  it("K1613-BRG-023 どちらも駄目：null を返し、状態は unsupported（「この PC では動かせません」）。次からは読み込みを試さない", async () => {
    const native = fake("native", { loadFails: true });
    const wasm = fake("wasm", { loadFails: true });
    const e = engine([native, wasm]);
    expect(await e.embed(["a"])).toBeNull();
    const s = e.state();
    expect(s.state).toBe("unsupported");
    expect(s.state === "unsupported" && s.reason).toBe(UNSUPPORTED_TEXT);
    expect(await e.embed(["b"])).toBeNull();
    expect(native.loads).toBe(1);
    expect(wasm.loads).toBe(1);
  });

  it("K1613-BRG-024 使っている途中で落ちた：その回の文を WASM で作り直して答え、以後は WASM を使う。WASM も落ちたら null", async () => {
    const native = fake("native", { failFromRun: 3 }); // 1 回目は読み込みの確かめ・2 回目は成功・3 回目で落ちる
    const wasm = fake("wasm", { failFromRun: 3 });
    const e = engine([native, wasm]);
    expect(await e.embed(["a"])).toEqual([vec(1)]);
    expect(await e.embed(["b", "c"])).toEqual([vec(101), vec(102)]);
    expect(e.state()).toEqual({ state: "ready", backend: "wasm" });
    expect(await e.embed(["d"])).toBeNull();
    expect(e.state().state).toBe("unsupported");
  });

  it("K1613-BRG-025 同時に呼んでも読み込みは 1 回だけ。空の並びは読み込まずに空を返す", async () => {
    const native = fake("native");
    const e = engine([native]);
    expect(await e.embed([])).toEqual([]);
    expect(native.loads).toBe(0);
    const [a, b] = await Promise.all([e.embed(["a"]), e.embed(["b"])]);
    expect(a).toEqual([vec(1)]);
    expect(b).toEqual([vec(1)]);
    expect(native.loads).toBe(1);
  });
});

describe("K-1613 文の切り方と頭（Bridge）", () => {
  it("K1613-BRG-030 長い文は決まった字数ごとに切る：つなぐと元の文・1 つは上限の字数まで・上限の個数で打ち切る・短い文は 1 つ", () => {
    const long = "あ".repeat(CHUNK_CHARS * 2 + 500);
    const cs = chunks(long);
    expect(cs).toHaveLength(3);
    expect(cs.join("")).toBe(long);
    expect(cs.every((c) => Array.from(c).length <= CHUNK_CHARS)).toBe(true);
    expect(chunks("題名だけ")).toEqual(["題名だけ"]);
    expect(chunks("い".repeat(CHUNK_CHARS * (CHUNKS_MAX + 4)))).toHaveLength(CHUNKS_MAX);
    expect(chunks("abcdefg", 3, 2)).toEqual(["abc", "def"]);
  });

  it("K1613-BRG-031 絵文字などの 2 つ組の字を途中で割らない", () => {
    const s = "𠮷".repeat(7);
    const cs = chunks(s, 3, 16);
    expect(cs).toEqual(["𠮷𠮷𠮷", "𠮷𠮷𠮷", "𠮷"]);
    expect(cs.join("")).toBe(s);
  });

  it("K1613-BRG-032 Ruri v3 の頭：検索語は「検索クエリ: 」、文書は「検索文書: 」を付ける", () => {
    expect(QUERY_PREFIX).toBe("検索クエリ: ");
    expect(DOC_PREFIX).toBe("検索文書: ");
    expect(forQuery("見積")).toBe("検索クエリ: 見積");
    expect(forDocument("見積を出す")).toBe("検索文書: 見積を出す");
  });
});
