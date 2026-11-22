// 段 6 の承認の残りの口（止める・取り下げる・自分で直す・決めた履歴・次は誰が直すか）の試験が使う手助け（K-732 が持ち込む。K-733・K-742・K-744・K-750 が carry で使う）。
//   土台は K-63 の F5/approve-complete.harness.ts（本物の DB・本物の PC の印・承認待ちの種）。口の登録は葉ごとの hooks のファイル
//   apps/api/src/hooks/approval-more.ts の register（K-326）で、最初の要求の前に 1 回だけ読んで harness の hooks に足す。
//   準備で読まないのは、実装の前の切る段の smoke で、まだ無いファイルを準備で読んで準備ごと落とさないため（準備の赤と本体の赤を分ける・answer=8f745003d023）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { HookDeps, HookModule } from "../../../src/hooks/registry.js";
import type { Person } from "../fixture.js";
import { auth, f, hooks, limits, req } from "./approve-complete.harness.js";

const HOOK_FILE = join(
  fileURLToPath(new URL(".", import.meta.url)),
  "..",
  "..",
  "..",
  "src",
  "hooks",
  "approval-more.ts",
);
const MORE_OPS = [
  "stopApproval",
  "withdrawApproval",
  "editApproval",
  "returnApproval",
  "listApprovalHistory",
  "listApprovalQueue",
];

let ready: Promise<void> | null = null;
/** approval-more.ts の register を 1 回だけ読んで足し、この試験が 1 人で何度も押す口の上限を上げる（上限そのものは各葉の「上限」の行だけが確かめる） */
export const loadMore = (): Promise<void> =>
  (ready ??= (async () => {
    const m = (await import(HOOK_FILE)) as { register: HookModule };
    Object.assign(hooks, m.register.make({ appPool: f.pool } as unknown as HookDeps));
    for (const op of MORE_OPS) limits[op] = 100_000;
  })());

const post = async (p: Person, path: string, body: unknown) => {
  await loadMore();
  return req("POST", path, { body, headers: auth(p) });
};
export const stopApproval = (p: Person, id: string, body: unknown = {}) => post(p, `/approvals/${id}/stop`, body);
export const withdrawApproval = (p: Person, id: string, body: unknown = {}) =>
  post(p, `/approvals/${id}/withdraw`, body);
export const editApproval = (p: Person, id: string, body: unknown) => post(p, `/approvals/${id}/edit`, body);
export const returnTo = (p: Person, id: string, body: unknown) => post(p, `/approvals/${id}/return`, body);
export const history = async (p: Person, q = "") => {
  await loadMore();
  return req("GET", `/approvals/history${q}`, { headers: auth(p) });
};
export const queueMore = async (p: Person, q = "") => {
  await loadMore();
  return req("GET", `/approvals/queue${q}`, { headers: auth(p) });
};
