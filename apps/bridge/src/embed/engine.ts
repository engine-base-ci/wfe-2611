// 埋め込みの実行の部品の境界（K-1613・D-193.4）。本物（transformers.js＋onnxruntime-node・駄目なら WASM）は backends.ts、
// 試験は作り物の Backend を差す。ここは「遅らせて読み込む・落ちたら次の部品に倒す・全部駄目なら『この PC では動かせない』」だけを持つ。
//   ・作っただけでは読み込まない。最初に作る時に読み込み、短い文で 1 回確かめる（次元・数・個数）
//   ・読み込めない・確かめの答えの形が違う・使っている途中で落ちた部品は二度と使わず、次の部品でその回の文を作り直す
//   ・全部駄目なら null を返し、以後は読み込みを試さない（Bridge を立ち上げ直すまで）
export const UNSUPPORTED_TEXT = "この PC では検索のモデルを動かせません";

export interface ModelRef {
  /** モデルのファイルを置いたフォルダ（中に config.json・tokenizer.json・onnx/…） */
  dir: string;
  key: string;
  /** ONNX の種類（目録の dtype。q8 など） */
  dtype: string;
}
/** 文の並びを、同じ数のベクトルの並びにする関数 */
export type EmbedFn = (texts: string[]) => Promise<number[][]>;
/** 実行の部品 1 つ（onnxruntime-node＝native・WASM＝wasm） */
export interface Backend {
  name: "native" | "wasm";
  load: (model: ModelRef) => Promise<EmbedFn>;
}
export type EngineState =
  { state: "idle" } | { state: "ready"; backend: string } | { state: "unsupported"; reason: string };
export interface Engine {
  /** 作れなければ null（この PC では動かせない） */
  embed: (texts: string[]) => Promise<number[][] | null>;
  state: () => EngineState;
}
export interface EngineDeps {
  /** 試す順（先頭から） */
  backends: Backend[];
  /** モデルの次元（答えの確かめに使う） */
  dim: number;
  model: ModelRef;
  /** 記録（部品が落ちた・倒した）。文の中身は出さない */
  onNote?: (text: string) => void;
}

const PROBE = "確かめ";
const why = (e: unknown): string => (e instanceof Error ? e.name : "Error");

export function createEngine(d: EngineDeps): Engine {
  let state: EngineState = { state: "idle" };
  /** 次に試す部品の番号 */
  let next = 0;
  let active: { name: string; run: EmbedFn } | null = null;
  /** 読み込みと作る処理は 1 本ずつ（同時に呼ばれても読み込みは 1 回） */
  let chain: Promise<unknown> = Promise.resolve();

  const wellFormed = (out: unknown, count: number): out is number[][] =>
    Array.isArray(out) &&
    out.length === count &&
    out.every(
      (v) => Array.isArray(v) && v.length === d.dim && v.every((x) => typeof x === "number" && Number.isFinite(x)),
    );
  /** 部品を動かして、形の合う答えだけを返す（合わなければ投げる） */
  const runChecked = async (run: EmbedFn, texts: string[]): Promise<number[][]> => {
    const out: unknown = await run(texts);
    if (!wellFormed(out, texts.length)) throw new RangeError("答えの形がモデルと合わない");
    return out;
  };
  /** 次に使える部品を読み込む。もう無ければ null */
  const loadNext = async (): Promise<{ name: string; run: EmbedFn } | null> => {
    while (next < d.backends.length) {
      const b = d.backends[next]!;
      next += 1;
      try {
        const run = await b.load(d.model);
        await runChecked(run, [PROBE]);
        return { name: b.name, run };
      } catch (e) {
        d.onNote?.(`検索のモデルの実行の部品 ${b.name} を使えませんでした（${why(e)}）`);
      }
    }
    return null;
  };
  const embedOnce = async (texts: string[]): Promise<number[][] | null> => {
    for (;;) {
      if (state.state === "unsupported") return null;
      active ??= await loadNext();
      if (!active) {
        state = { state: "unsupported", reason: UNSUPPORTED_TEXT };
        d.onNote?.(UNSUPPORTED_TEXT);
        return null;
      }
      state = { state: "ready", backend: active.name };
      try {
        return await runChecked(active.run, texts);
      } catch (e) {
        d.onNote?.(`検索のモデルの実行の部品 ${active.name} が途中で落ちました（${why(e)}）`);
        active = null; // この部品は二度と使わない。次の部品で同じ文を作り直す
      }
    }
  };

  return {
    embed: (texts) => {
      if (texts.length === 0) return Promise.resolve([]);
      const p = chain.then(() => embedOnce(texts));
      chain = p.catch(() => undefined);
      return p;
    },
    state: () => state,
  };
}
