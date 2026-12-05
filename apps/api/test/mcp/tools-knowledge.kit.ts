// K-1534「MCP の道具（M9・21 個）：ナレッジ」の試験が共有する小さな道具（行は tools-knowledge-*.test.ts）。
//   道具の定義は apps/api/src/mcp/tools/knowledge.ts（この葉が書く）。道具の型と道具が口を呼ぶ形は土台 K-1516 の apps/api/src/mcp/types.ts。
//   道具の中身は「契約の口を 1 つ中で呼ぶ」だけ（判定を別に持たない・mcp-tools.md の前提）。だから試験は、土台の ctx.call を
//   本物の口の入口（createApp・契約の op・葉の hooks・本物の Postgres）につないだ差し込み口で置き換え、
//   「どの口を・どの道の値と体で呼んだか」と「口の答えをそのまま返したか」と「DB が変わったか」を見る。
//   ログイン・プランの可否・「本人（Claude から）」の記録は土台 K-1516 の 1 か所なので、ここでは見ない（K-1516 の行が受ける）。
//   道具のファイルは試験の本体（it の中）で読む（実装の前の smoke で、まだ無いファイルを準備で読んで準備ごと落とさない・answer=8f745003d023）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { ENDPOINTS } from "@kaname/contracts";
import type { ApiRequest, McpTool, ToolCtx, ToolResult } from "../../src/mcp/types.js";
import type { KnowledgeHarness, Person } from "../features/F9/knowledge.harness.js";

export type Json = Record<string, unknown>;

/** 道具が呼んだ口と要求（道具が ctx.call に渡したまま） */
export interface Call {
  op: string;
  req: ApiRequest;
}

/** 道具の表（mcp-tools.md の M9・並びも表のまま）。名前 → 呼ぶ口 */
export const TOOL_OPS: ReadonlyArray<readonly [string, string]> = [
  ["get_knowledge_tree", "getKnowledgeTree"],
  ["get_knowledge_page", "getKnowledgePage"],
  ["list_knowledge_versions", "listKnowledgeVersions"],
  ["get_knowledge_page_version", "getKnowledgePageVersion"],
  ["find_similar_knowledge", "findSimilarKnowledge"],
  ["get_knowledge_review", "getKnowledgeReview"],
  ["create_knowledge_page", "createKnowledgePage"],
  ["save_knowledge_draft", "saveKnowledgeDraft"],
  ["discard_knowledge_draft", "discardKnowledgeDraft"],
  ["publish_knowledge_page", "publishKnowledgePage"],
  ["move_knowledge_page", "updateKnowledgePage"],
  ["copy_knowledge_page", "copyKnowledgePage"],
  ["delete_knowledge_page", "deleteKnowledgePage"],
  ["set_knowledge_must", "setKnowledgeMust"],
  ["create_knowledge_folder", "createKnowledgeFolder"],
  ["update_knowledge_folder", "updateKnowledgeFolder"],
  ["delete_knowledge_folder", "deleteKnowledgeFolder"],
  ["get_knowledge_shares", "getKnowledgeShares"],
  ["set_knowledge_shares", "setKnowledgeShares"],
  ["request_knowledge_raise", "requestKnowledgeRaise"],
  ["withdraw_knowledge_request", "withdrawKnowledgeRequest"],
];

/** 道具のファイルを読む（it の中で呼ぶ） */
export const loadTools = async (): Promise<readonly McpTool[]> =>
  ((await import("../../src/mcp/tools/knowledge.js")) as { tools: readonly McpTool[] }).tools;

/** 名前で道具を 1 つ取る（無ければ試験の赤） */
export const toolOf = async (name: string): Promise<McpTool> => {
  const t = (await loadTools()).find((x) => x.name === name);
  if (!t) throw new Error(`道具が無い：${name}`);
  return t;
};

/** 土台の ctx.call の代わり：契約の口を本物の入口で、その人のログインで呼ぶ。成功は口の体をそのまま structuredContent に、
 *  断りは isError と { status, error, code(, details) }（土台 K-1516 の変え方と同じ形）。呼んだ口と要求は calls に貯める */
export const ctxFor = (h: KnowledgeHarness, p: Person): { ctx: ToolCtx; calls: Call[] } => {
  const calls: Call[] = [];
  const ctx: ToolCtx = {
    call: async (op: string, req: ApiRequest): Promise<ToolResult> => {
      calls.push({ op, req });
      await h.ready();
      const ep = ENDPOINTS.find((e) => e.operationId === op);
      if (!ep) throw new Error(`契約に無い口：${op}`);
      const path = ep.path
        .replace(/^\/api\/v1/, "")
        .replace(/:([a-z_]+)/g, (_m, k: string) => encodeURIComponent(req.path?.[k] ?? `:${k}`));
      const q = req.query && Object.keys(req.query).length > 0 ? `?${new URLSearchParams(req.query).toString()}` : "";
      const r = await h.req(ep.method, `${path}${q}`, {
        headers: h.as(p),
        ...(req.body === undefined ? {} : { body: req.body }),
      });
      const text = await r.text();
      const body = (text ? JSON.parse(text) : {}) as Json;
      return r.status >= 400
        ? { isError: true, structuredContent: { status: r.status, ...body }, content: [{ type: "text", text }] }
        : { structuredContent: body, content: [{ type: "text", text }] };
    },
  };
  return { ctx, calls };
};

/** 道具を 1 回呼ぶ（名前・人・引数）。答えと呼んだ口の記録を返す */
export const runTool = async (
  h: KnowledgeHarness,
  p: Person,
  name: string,
  args: Json,
): Promise<{ res: ToolResult; calls: Call[] }> => {
  const t = await toolOf(name);
  const { ctx, calls } = ctxFor(h, p);
  const res = await t.run(ctx, args);
  return { res, calls };
};

/** 成功の答えの data（断りなら試験の赤） */
export const dataOf = (res: ToolResult): Json => {
  if (res.isError) throw new Error(`断られた：${JSON.stringify(res.structuredContent)}`);
  return (res.structuredContent as Json)["data"] as Json;
};

/** 断りの答えの { status, code } */
export const errOf = (res: ToolResult): { status: unknown; code: unknown } => {
  const s = (res.structuredContent ?? {}) as Json;
  return { status: s["status"], code: s["code"] };
};
