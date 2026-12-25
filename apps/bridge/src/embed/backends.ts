// 埋め込みの実行の部品の本物（K-1613・D-193.4）：transformers.js（@huggingface/transformers）で、手元に置いたモデルのフォルダを読む。
//   native＝onnxruntime-node（device: cpu）。読み込めない PC（部品の動かない OS・CPU）は wasm（device: wasm）に倒す。順は engine.ts が決める。
//   ・部品は最初に使う時にだけ読み込む（Bridge の立ち上がりを重くしない）。頭の import でなく関数の中の require にするのはそのため。
//     部品の型は読まず、答えの形（pipeline・env が在る）をここで確かめる
//   ・外の網へモデルを取りに行かせない（allowRemoteModels = false）。読むのは model-fetch.ts が指紋を確かめて置いたフォルダだけ
//   ・Ruri v3 の作り方：平均の pooling＋長さ 1 への正規化（モデルの説明のとおり）。頭の言葉は text.ts が付ける
// ここは本物の部品に触るので、CI の試験では読み込まない（試験は engine.ts に作り物の Backend を差す）。本物で動くかは実機で確かめる
import { dirname } from "node:path";
import type { Backend, EmbedFn, ModelRef } from "./engine";

interface Tensor {
  tolist: () => unknown;
}
type Extractor = (texts: string[], o: { pooling: "mean"; normalize: true }) => Promise<Tensor>;
interface Lib {
  env: { allowRemoteModels: boolean; allowLocalModels: boolean; localModelPath: string };
  pipeline: (
    task: "feature-extraction",
    model: string,
    o: { device: string; dtype: string; local_files_only: boolean },
  ) => Promise<Extractor>;
}

function loadLib(): Lib {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- 最初に使う時まで読み込みを遅らせる（頭の import にしない）
  const m: unknown = require("@huggingface/transformers");
  const lib = m as Partial<Lib> | null;
  if (!lib || typeof lib.pipeline !== "function" || typeof lib.env !== "object" || lib.env === null)
    throw new TypeError("transformers.js の形が違う");
  return lib as Lib;
}

const backend = (name: "native" | "wasm", device: string): Backend => ({
  name,
  load: async (model: ModelRef): Promise<EmbedFn> => {
    const lib = loadLib();
    lib.env.allowRemoteModels = false;
    lib.env.allowLocalModels = true;
    lib.env.localModelPath = `${dirname(model.dir)}/`;
    const extractor = await lib.pipeline("feature-extraction", model.key, {
      device,
      dtype: model.dtype,
      local_files_only: true,
    });
    return async (texts: string[]): Promise<number[][]> => {
      const out = await extractor(texts, { pooling: "mean", normalize: true });
      return out.tolist() as number[][]; // 形（個数・次元・数）は engine.ts が毎回確かめる
    };
  },
});

/** 試す順：onnxruntime-node → WASM */
export const defaultBackends = (): Backend[] => [backend("native", "cpu"), backend("wasm", "wasm")];
