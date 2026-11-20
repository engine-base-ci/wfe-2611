// 葉 K-439「業務の型の候補を読む口（listWorkTypeCandidates）」が、共有の試験 ../k144-contract.test.ts に足す分（置き方は README.md・K-378）。
//   入口の uuid の行（道の値 :id）1 つ。行 ID は 段 5 の枠（K144-API-5NN）の 539。
//   口の振る舞い（apps/api/src/hooks/work-type-candidates.ts の register）は、最初の要求の前に 1 回だけ読む（準備で読まない：実装の前の smoke で、
//   まだ無いファイルを準備で読んで準備ごと落とさない・answer=8f745003d023）。パスは組み立てて読む（無いファイルの静的な import で落とさない）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { HookDeps, HookModule } from "../../../../src/hooks/registry.js";
import type { K144Leaf } from "./_base.js";

const HOOKS_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..", "src", "hooks");

export const leaf: K144Leaf = {
  setup: (f) => {
    let loading: Promise<void> | null = null;
    const load = async (): Promise<void> => {
      const m = (await import(join(HOOKS_DIR, "work-type-candidates.ts"))) as { register: HookModule }; // K-439
      Object.assign(f.hooks, m.register.make({ appPool: f.pool } as unknown as HookDeps));
    };
    const base = f.req;
    f.req = async (method, path, o) => {
      await (loading ??= load());
      return base(method, path, o);
    };
  },
  UUID_PARAM_CASES: [
    ["K144-API-539", "listWorkTypeCandidates", "path", "id"], // K-439
  ],
};
