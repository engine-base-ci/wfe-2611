// MCP の道具 M7（実行・5 個・K-1532）：Claude 自身がチケットの仕事をする（D-191.9）。道具は契約の口を中で 1 回呼び、答えを toResult で写すだけ。
//   識別子の欄（ticket_id・run_id）は K-1516 の checkInput に任せる（description に「uuid」・PM の決め P5・P13）。字数の決まりは口の契約が持つ。
//   1 つの道具は name → title → description → operationIds の順に字で書く（K-1516 の照らしの検査が字で読む）
import { toResult } from "../gate.js";
import type { ApiCall, CallApi, McpTool, ToolContext, ToolResult } from "../types.js";

const call = async (api: CallApi, ctx: ToolContext, op: string, req: ApiCall): Promise<ToolResult> =>
  toResult(await api(op, req), ctx.openLink("/"));

/** 送られた欄だけ（undefined の欄を足さない） */
const pick = (input: Record<string, unknown>, keys: readonly string[]): Record<string, unknown> =>
  Object.fromEntries(keys.filter((k) => input[k] !== undefined).map((k) => [k, input[k]]));

export const tools: readonly McpTool[] = [
  {
    name: "run_get",
    title: "実行の進みを見る",
    description:
      "Kaname のチケットの実施事項・確認項目と、今の Claude の実行（進み・聞いていること・結果）を 1 つで読みます。頼めるか・止められるかも返します",
    operationIds: ["getTicketClaudeRun"],
    readOnly: true,
    destructive: false,
    group: "run",
    card: null, // K-1606：読むだけの道具はカードを出さない（実行のカードは中から run_get で読み直す）
    inputSchema: {
      type: "object",
      properties: { ticket_id: { type: "string", description: "チケットの id（uuid）" } },
      required: ["ticket_id"],
      additionalProperties: false,
    },
    run: (input, api, ctx) => call(api, ctx, "getTicketClaudeRun", { params: { id: String(input["ticket_id"]) } }),
  },
  {
    name: "run_start",
    title: "チケットの仕事を始める",
    description:
      "Claude 自身がこのチケットの仕事を始めた印を Kaname に残します（実行の 1 行・やり取り・記録）。実施事項のあるチケットで、走っている実行が無いときだけ始められます",
    operationIds: ["startTicketClaudeRun"],
    readOnly: false,
    destructive: false,
    group: "run",
    card: "run",
    inputSchema: {
      type: "object",
      properties: { ticket_id: { type: "string", description: "チケットの id（uuid）" } },
      required: ["ticket_id"],
      additionalProperties: false,
    },
    run: (input, api, ctx) =>
      call(api, ctx, "startTicketClaudeRun", { params: { id: String(input["ticket_id"]) }, body: {} }),
  },
  {
    name: "run_progress",
    title: "進みを残す",
    description:
      "始めた実行に、いま何をしているか（note）・読んだ物（read）・書いた物（wrote）・人に聞きたいこと（ask）を 1 つ残します。10 分記録が無いと止まった扱いになります",
    operationIds: ["reportClaudeRunProgress"],
    readOnly: false,
    destructive: false,
    group: "run",
    card: null, // K-1606：1 回の実行で何度も呼ぶのでカードを出さない（run_start のカードが 10 秒ごとに読み直して 1 枚で見せる）
    inputSchema: {
      type: "object",
      properties: {
        run_id: { type: "string", description: "run_start で始めた実行の id（uuid）" },
        kind: { type: "string", description: "記録の種類", enum: ["note", "read", "wrote", "ask"] },
        text: { type: "string", description: "記録の字（500 字まで）" },
      },
      required: ["run_id", "kind", "text"],
      additionalProperties: false,
    },
    run: (input, api, ctx) =>
      call(api, ctx, "reportClaudeRunProgress", {
        params: { id: String(input["run_id"]) },
        body: { kind: input["kind"], text: input["text"] },
      }),
  },
  {
    name: "run_result",
    title: "結果を残す",
    description:
      "実行の結果を残します。done は成果物（artifact）と確認項目の答え（checks）を残して承認待ちにします。failed は理由（reason）を残して止めます",
    operationIds: ["finishClaudeRun"],
    readOnly: false,
    destructive: false,
    group: "run",
    card: null, // K-1606：同上（run_start のカードが結果まで 1 枚で見せる）
    inputSchema: {
      type: "object",
      properties: {
        run_id: { type: "string", description: "run_start で始めた実行の id（uuid）" },
        outcome: {
          type: "string",
          description: "結果（done＝作り終えた・failed＝できなかった）",
          enum: ["done", "failed"],
        },
        artifact: { type: "string", description: "成果物の本文（done のとき・20000 字まで）" },
        checks: {
          type: "array",
          description: "確認項目の答えの並び（{id, ok, note?}・100 件まで）",
          items: { type: "object", description: "確認項目の id と、合っているか（ok）と一言（note）" },
        },
        reason: { type: "string", description: "できなかった理由（failed のとき・500 字まで）" },
      },
      required: ["run_id", "outcome"],
      additionalProperties: false,
    },
    run: (input, api, ctx) =>
      call(api, ctx, "finishClaudeRun", {
        params: { id: String(input["run_id"]) },
        body: pick(input, ["outcome", "artifact", "checks", "reason"]),
      }),
  },
  {
    name: "run_stop",
    title: "実行を止める",
    description:
      "動いている Claude の実行を止めます。止められるのは頼んだ人とワークスペースの管理者だけで、止めた後の書き込みは断られます",
    operationIds: ["stopActionRun"],
    readOnly: false,
    destructive: true,
    group: "run",
    card: "run",
    visibility: ["app"],
    inputSchema: {
      type: "object",
      properties: { run_id: { type: "string", description: "止める実行の id（uuid）" } },
      required: ["run_id"],
      additionalProperties: false,
    },
    run: (input, api, ctx) => call(api, ctx, "stopActionRun", { params: { id: String(input["run_id"]) }, body: {} }),
  },
];
