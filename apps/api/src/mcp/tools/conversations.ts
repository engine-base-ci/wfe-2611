// K-1535 MCP の道具（M10・5 個）：会話（読む・整理）。
// 道具は今の会話の口（op.ts の入口：上限→認証→役→行の守り）を中で 1 回呼び、答えを toResult で写すだけ。
// 判定（本人かどうか・消した会話・別の会社）は口と DB の関数（app.conversation_*・app.agent_conversation_*）のまま持ち、道具の側で見ない。
// 識別子の前後の空白と形は K-1516 の checkInput が見る（description の「uuid」が印・P5・P13）。ここでは小文字にそろえて params.id に入れるだけ。
// 会話を作る・話す・止める・添付・流れは自分の AI（Bridge）に仕事を投げる口なので道具にしない（D-191.5・answer=f2c71ff2f154）。
// チケットとの結び（ticket_id）は入力に出さない（answer=b738a900d1dd・A2）。
// 照らしの検査が字で読むので、1 つの道具は name → … → operationIds の順に字で書く（名前の参照・定数を使わない）。
import type { McpTool } from "../types.js";
import { toResult } from "../gate.js";

type Input = Record<string, unknown>;

/** 識別子を小文字にそろえる（大文字の uuid も同じ物を指す） */
const idOf = (input: Input): string => String(input["id"]).toLowerCase();

/** query は渡した欄だけを字で（limit は口が字で受けて確かめる） */
const queryOf = (input: Input, keys: readonly string[]): Record<string, string> =>
  Object.fromEntries(keys.filter((k) => input[k] !== undefined).map((k) => [k, String(input[k])]));

/** update_conversation の入力を口の体に写す（星は starred_at の時刻か null に・渡さなかった欄は鍵ごと入れない） */
const patchOf = (input: Input): Input => ({
  ...(input["title"] !== undefined ? { title: input["title"] } : {}),
  ...(input["starred"] !== undefined
    ? { starred_at: input["starred"] === true ? new Date().toISOString() : null }
    : {}),
  ...(input["incognito"] !== undefined ? { incognito: input["incognito"] } : {}),
});

export const tools: readonly McpTool[] = [
  {
    name: "list_conversations",
    title: "自分の AI との会話の一覧を読む",
    description:
      "自分の AI との会話の一覧を新しい順に返します。続きは答えの meta.cursor を次の cursor に入れて読みます（null なら終わり）。チケットや作る画面の会話・消した会話は出ません。",
    operationIds: ["listConversations"],
    readOnly: true,
    destructive: false,
    group: "conversation",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        limit: { type: "integer", description: "返す件数（1〜100・既定 30）" },
        cursor: { type: "string", description: "続きの印（前の答えの meta.cursor）" },
      },
      additionalProperties: false,
    },
    run: async (input, api, ctx) =>
      toResult(await api("listConversations", { query: queryOf(input, ["limit", "cursor"]) }), ctx.openLink("/")),
  },
  {
    name: "get_conversation",
    title: "会話 1 つを読む",
    description: "自分の会話 1 つを、題名・星・記憶に使わないかと行（古い順）といっしょに返します。",
    operationIds: ["getConversation"],
    readOnly: true,
    destructive: false,
    group: "conversation",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string", description: "会話の id（uuid）" },
      },
      required: ["id"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) =>
      toResult(await api("getConversation", { params: { id: idOf(input) } }), ctx.openLink("/")),
  },
  {
    name: "list_conversation_messages",
    title: "会話の行を読む（古い分へ続く）",
    description:
      "自分の会話の行を、新しい方から limit 件ずつ返します。古い分は答えの meta.cursor を次の cursor に入れて読みます（null なら終わり）。",
    operationIds: ["listConversationMessages"],
    readOnly: true,
    destructive: false,
    group: "conversation",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string", description: "会話の id（uuid）" },
        limit: { type: "integer", description: "返す件数（1〜200・既定 50）" },
        cursor: { type: "string", description: "続きの印（前の答えの meta.cursor）" },
      },
      required: ["id"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) =>
      toResult(
        await api("listConversationMessages", {
          params: { id: idOf(input) },
          query: queryOf(input, ["limit", "cursor"]),
        }),
        ctx.openLink("/"),
      ),
  },
  {
    name: "update_conversation",
    title: "会話の題名・星・記憶に使わないを直す",
    description:
      "自分の会話の題名・星・記憶に使わないを直し、直した会話を返します。title・starred・incognito の 1 つ以上を渡します。",
    operationIds: ["updateConversation"],
    readOnly: false,
    destructive: false,
    group: "conversation",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string", description: "会話の id（uuid）" },
        title: { type: "string", description: "新しい題名（空白だけは不可）" },
        starred: { type: "boolean", description: "星を付けるなら true・外すなら false" },
        incognito: { type: "boolean", description: "記憶に使わないなら true・使うなら false" },
      },
      required: ["id"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) => {
      const body = patchOf(input);
      if (Object.keys(body).length === 0)
        return { isError: true, content: [{ type: "text", text: "直す物（title・starred・incognito）がありません" }] };
      return toResult(await api("updateConversation", { params: { id: idOf(input) }, body }), ctx.openLink("/"));
    },
  },
  {
    name: "delete_conversation",
    title: "会話を消す",
    description: "自分の会話を消します。消した会話は戻せず、一覧にも出なくなります。",
    operationIds: ["deleteConversation"],
    readOnly: false,
    destructive: true,
    group: "conversation",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string", description: "会話の id（uuid）" },
      },
      required: ["id"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) =>
      toResult(await api("deleteConversation", { params: { id: idOf(input) } }), ctx.openLink("/")),
  },
];
