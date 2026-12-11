// K-1534「MCP の道具（M9・21 個）：ナレッジ」の試験が共有する小さな道具（行は tools-knowledge-*.test.ts）。
//   道具の定義は apps/api/src/mcp/tools/knowledge.ts（この葉が書く・export const tools）。道具の型（McpTool）と、道具が口を呼ぶ形
//   （run(input, api, ctx)・api(operationId, { params, query, body }) が口の答え { status, body } を返す・道具は土台の toResult で道具の答えに変える・ctx は tenantId・memberId・clientName・openLink）は
//   土台 K-1516（apps/api/src/mcp/types.ts・gate.ts）。
//   道具の中身は「契約の口を 1 つ中で呼ぶ」だけ（判定を別に持たない・mcp-tools.md の前提）。だから試験は、土台の api を
//   本物の口の入口（createApp・契約の op・葉の hooks・本物の Postgres）につないだ差し込み口で置き換え、
//   「どの口を・どの道の値と問い合わせと体で呼んだか」と「口の答え」と「道具の答えが断りか」と「DB が変わったか」を見る。
//   ログイン・プランの可否・「本人（Claude から）」の記録・断りの文は土台 K-1516 の 1 か所なので、ここでは見ない（K-1516 の行が受ける）。
//   道具のファイルは試験の本体（it の中）で読む（実装の前の smoke で、まだ無いファイルを準備で読んで準備ごと落とさない・answer=8f745003d023）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { expect } from "vitest";
import { ENDPOINTS } from "@kaname/contracts";
import type { McpTool } from "../../src/mcp/types.js";
import type { KnowledgeHarness, Person } from "../features/F9/knowledge.harness.js";

export type Json = Record<string, unknown>;
/** 試験の Kaname の画面の住所（土台の ctx.openLink の頭） */
const WEB = "https://app.kaname.test";

/** 道具が api に渡す要求（params の鍵は契約の道の :id・:v） */
export interface ApiReq {
  params?: Record<string, string>;
  query?: Record<string, string>;
  body?: unknown;
}
/** 口の答え（契約の op の答えのまま） */
export interface ApiReply {
  status: number;
  body: Json;
}
/** 道具が呼んだ口と要求（道具が api に渡したまま） */
export interface Call {
  op: string;
  req: ApiReq;
}
/** 道具の答え（MCP の CallToolResult の要るところだけ） */
export interface ToolOut {
  isError?: boolean;
  structuredContent?: unknown;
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

/** 土台の api の代わり：契約の口を本物の入口で、その人のログインで呼び、口の答え { status, body } を返す。呼んだ口と要求と答えは貯める */
export const apiFor = (
  h: KnowledgeHarness,
  p: Person,
): { api: (op: string, req: ApiReq) => Promise<ApiReply>; calls: Call[]; replies: ApiReply[] } => {
  const calls: Call[] = [];
  const replies: ApiReply[] = [];
  const api = async (op: string, req: ApiReq): Promise<ApiReply> => {
    calls.push({ op, req });
    await h.ready();
    const ep = ENDPOINTS.find((e) => e.operationId === op);
    if (!ep) throw new Error(`契約に無い口：${op}`);
    const path = ep.path
      .replace(/^\/api\/v1/, "")
      .replace(/:([a-z_]+)/g, (_m, k: string) => encodeURIComponent(req.params?.[k] ?? `:${k}`));
    const q = req.query && Object.keys(req.query).length > 0 ? `?${new URLSearchParams(req.query).toString()}` : "";
    const r = await h.req(ep.method, `${path}${q}`, {
      headers: h.as(p),
      ...(req.body === undefined ? {} : { body: req.body }),
    });
    const text = await r.text();
    const reply = { status: r.status, body: (text ? JSON.parse(text) : {}) as Json };
    replies.push(reply);
    return reply;
  };
  return { api, calls, replies };
};

/** 道具を 1 回呼ぶ（名前・人・引数）。道具の答え・呼んだ口の記録・最後の口の答えを返す */
export const runTool = async (
  h: KnowledgeHarness,
  p: Person,
  name: string,
  args: Json,
): Promise<{ res: ToolOut; calls: Call[]; reply: ApiReply }> => {
  const t = await toolOf(name);
  const { api, calls, replies } = apiFor(h, p);
  const ctx = {
    tenantId: p.tenantId,
    memberId: p.id,
    clientName: "Claude",
    openLink: (path: string): string => `${WEB}${path}`,
  };
  const run = t.run as unknown as (i: Json, a: typeof api, c: typeof ctx) => Promise<ToolOut>;
  const res = await run(args, api, ctx);
  return { res, calls, reply: replies[replies.length - 1]! };
};

/** 成功の道具の答えの data（断りなら試験の赤）。道具の答えが断りでないこと・道具の答え（structuredContent）が口の答えの体と同じこと
 *  （口の答えを捨てたり直したりしていない）を見てから、道具の答えの data を返す */
export const dataOf = (o: { res: ToolOut; reply: ApiReply }): Json => {
  if (o.res.isError || o.reply.status >= 400) throw new Error(`断られた：${JSON.stringify(o.reply)}`);
  expect(o.res.structuredContent).toEqual(o.reply.body);
  return (o.res.structuredContent as Json)["data"] as Json;
};

/** 断りの { status, code }：道具の答えは isError true で、structuredContent は土台の toResult の形 { status, code }（K1516-API-020） */
export const errOf = (o: { res: ToolOut }): { isError: unknown; status: unknown; code: unknown } => {
  const s = (o.res.structuredContent ?? {}) as Json;
  return { isError: o.res.isError, status: s["status"], code: s["code"] };
};
