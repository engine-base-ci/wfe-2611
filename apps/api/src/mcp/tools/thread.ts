// K-1528 MCP の道具（M3・8 個）：スレッドと決定。
// 道具は今の口（op.ts の入口：上限→認証→役→権限の言葉→行の守り）を中で 1 回呼び、答えを toResult で写すだけ。
// 書く・消すの判定（本人だけ・マネージャーは消すだけ・閲覧のみは決定を足せない 等）は口と DB の関数のまま（道具の側で役割を見ない）。
// 識別子の前後の空白と形は K-1516 の checkInput が見る（description の「uuid」が印・P5・P13）。ここでは小文字にそろえて params.id に入れるだけ。
// 照らしの検査が字で読むので、1 つの道具は name → … → operationIds の順に字で書く（名前の参照・定数を使わない）。
import type { McpTool } from "../types.js";
import { toResult } from "../gate.js";

type Input = Record<string, unknown>;

/** 識別子を小文字にそろえる（大文字の uuid も同じ物を指す） */
const idOf = (input: Input, key: string): string => String(input[key]).toLowerCase();

/** 渡した欄だけを新しい物に写す（渡さなかった欄は鍵ごと入れない） */
const pick = (input: Input, keys: readonly string[]): Input =>
  Object.fromEntries(keys.filter((k) => input[k] !== undefined).map((k) => [k, input[k]]));

/** query は渡した欄だけを字で */
const queryOf = (input: Input, keys: readonly string[]): Record<string, string> =>
  Object.fromEntries(keys.filter((k) => input[k] !== undefined).map((k) => [k, String(input[k])]));

export const tools: readonly McpTool[] = [
  {
    name: "list_ticket_timeline",
    title: "やり取りを読む",
    description:
      "チケットのやり取り（書き込み・段の動きなどの記録）を返します。新しい方から limit 件を古い順に並べ、前は before_at と before_id で読みます。そのチケットが見える人だけが読めます。",
    operationIds: ["listTicketTimeline"],
    readOnly: true,
    destructive: false,
    group: "view",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        ticket_id: { type: "string", description: "チケットの id（uuid）" },
        filter: {
          type: "string",
          description:
            "絞り込み：all（全部）・talk（書き込みだけ）・mine（ほかの人が自分に @ か知らせを付けた書き込み）",
          enum: ["all", "talk", "mine"],
        },
        limit: { type: "integer", description: "返す件数（1〜100）" },
        before_at: { type: "string", description: "前を読むときの境目の時刻（前の答えの一番古い行の at）" },
        before_id: { type: "string", description: "前を読むときの境目の行の id（uuid・前の答えの一番古い行の id）" },
      },
      required: ["ticket_id"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) =>
      toResult(
        await api("listTicketTimeline", {
          params: { id: idOf(input, "ticket_id") },
          query: queryOf(input, ["filter", "limit", "before_at", "before_id"]),
        }),
        ctx.openLink("/"),
      ),
  },
  {
    name: "post_ticket_message",
    title: "やり取りに書く",
    description:
      "チケットのやり取りに書き込みます。@ で人に知らせ、ほかの書き込みを引用できます。そのチケットが見える人なら閲覧のみの人も書けます。段は動かしません。",
    operationIds: ["createTicketMessage"],
    readOnly: false,
    destructive: false,
    group: "talk",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        ticket_id: { type: "string", description: "チケットの id（uuid）" },
        body: { type: "string", description: "書き込む本文" },
        mention_member_ids: {
          type: "array",
          description: "@ で知らせる人の id の並び（uuid）",
          items: { type: "string", description: "人の id（uuid）" },
        },
        notify_member_ids: {
          type: "array",
          description: "受け箱に知らせる人の id の並び（uuid）",
          items: { type: "string", description: "人の id（uuid）" },
        },
        quote_of_id: { type: "string", description: "引用する書き込みの id（uuid）" },
      },
      required: ["ticket_id", "body"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) =>
      toResult(
        await api("createTicketMessage", {
          params: { id: idOf(input, "ticket_id") },
          body: pick(input, ["body", "mention_member_ids", "notify_member_ids", "quote_of_id"]),
        }),
        ctx.openLink("/"),
      ),
  },
  {
    name: "update_ticket_message",
    title: "書き込みを直す",
    description: "自分の書き込みの本文と @ を直します。直した書き込みが返ります。書いた本人だけが直せます。",
    operationIds: ["updateTicketMessage"],
    readOnly: false,
    destructive: false,
    group: "talk",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        message_id: { type: "string", description: "直す書き込みの id（uuid）" },
        body: { type: "string", description: "新しい本文" },
        mention_member_ids: {
          type: "array",
          description: "@ で知らせる人の id の並び（uuid）",
          items: { type: "string", description: "人の id（uuid）" },
        },
      },
      required: ["message_id", "body"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) =>
      toResult(
        await api("updateTicketMessage", {
          params: { id: idOf(input, "message_id") },
          body: pick(input, ["body", "mention_member_ids"]),
        }),
        ctx.openLink("/"),
      ),
  },
  {
    name: "delete_ticket_message",
    title: "書き込みを消す",
    description: "書き込みを消します。消すと戻せません。書いた本人とマネージャーが消せます。",
    operationIds: ["deleteTicketMessage"],
    readOnly: false,
    destructive: true,
    group: "talk",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        message_id: { type: "string", description: "消す書き込みの id（uuid）" },
      },
      required: ["message_id"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) =>
      toResult(await api("deleteTicketMessage", { params: { id: idOf(input, "message_id") } }), ctx.openLink("/")),
  },
  {
    name: "star_ticket_message",
    title: "書き込みに ☆",
    description:
      "書き込みに ☆ を付けます。押すたびに付く・外れる（今の印は答えの starred）。そのチケットが見える人が押せます。",
    operationIds: ["starTicketMessage"],
    readOnly: false,
    destructive: false,
    group: "talk",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        message_id: { type: "string", description: "☆ を押す書き込みの id（uuid）" },
      },
      required: ["message_id"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) =>
      toResult(
        await api("starTicketMessage", { params: { id: idOf(input, "message_id") }, body: {} }),
        ctx.openLink("/"),
      ),
  },
  {
    name: "list_ticket_decisions",
    title: "決定を読む",
    description:
      "チケットで決めたこと（決定）の一覧を返します。meta.can_write は決定を足せるかどうかです。そのチケットが見える人が読めます。",
    operationIds: ["listTicketDecisions"],
    readOnly: true,
    destructive: false,
    group: "view",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        ticket_id: { type: "string", description: "チケットの id（uuid）" },
      },
      required: ["ticket_id"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) =>
      toResult(await api("listTicketDecisions", { params: { id: idOf(input, "ticket_id") } }), ctx.openLink("/")),
  },
  {
    name: "create_ticket_decision",
    title: "決定を記録する",
    description:
      "チケットに決めたことを記録します。やり取りにも決定の行が増えます。書ける人が記録でき、閲覧のみの人は記録できません。",
    operationIds: ["createTicketDecision"],
    readOnly: false,
    destructive: false,
    group: "create",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        ticket_id: { type: "string", description: "チケットの id（uuid）" },
        text: { type: "string", description: "決めたこと" },
        reason: { type: "string", description: "決めた訳" },
        decided_by_member_id: { type: "string", description: "決めた人の id（uuid・無ければ自分）" },
        decided_note: { type: "string", description: "決めた場の書き添え（打ち合わせで・先方と 等）" },
        source_message_id: { type: "string", description: "元になった書き込みの id（uuid）" },
        promoted_to: { type: "string", description: "チケットに上げるときは ticket", enum: ["ticket"] },
      },
      required: ["ticket_id", "text"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) =>
      toResult(
        await api("createTicketDecision", {
          params: { id: idOf(input, "ticket_id") },
          body: pick(input, [
            "text",
            "reason",
            "decided_by_member_id",
            "decided_note",
            "source_message_id",
            "promoted_to",
          ]),
        }),
        ctx.openLink("/"),
      ),
  },
  {
    name: "update_ticket_decision",
    title: "決定を改める・取り消す",
    description:
      "決定を改める（revise：新しい決定を作り、古い決定は改められた印が付く）か、取り消す（cancel：理由が要る）。書ける人ができ、閲覧のみの人はできません。もう改められた決定は改められません。",
    operationIds: ["updateTicketDecision"],
    readOnly: false,
    destructive: false,
    group: "update",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        decision_id: { type: "string", description: "決定の id（uuid）" },
        action: { type: "string", description: "revise（改める）か cancel（取り消す）", enum: ["revise", "cancel"] },
        text: { type: "string", description: "改めた後の決めたこと（revise のとき）" },
        reason: { type: "string", description: "訳（cancel のときは要る）" },
      },
      required: ["decision_id", "action"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) =>
      toResult(
        await api("updateTicketDecision", {
          params: { id: idOf(input, "decision_id") },
          body: { action: input["action"], ...pick(input, ["text", "reason"]) },
        }),
        ctx.openLink("/"),
      ),
  },
];
