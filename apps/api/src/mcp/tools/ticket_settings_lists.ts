// K-1540：チケットの設定 2（段・優先・マイルストーン）の道具 15。判定は今の口（K-705・K-1422・K-1423・K-1490・K-1491）。道具の側で弾かない。
//   どの道具も今の口を K-1516 の中の呼び出し（api）で 1 回呼び、答えを toResult で写すだけ（決め D-191.5）。
//   入力の形・識別子（description に「uuid」）の揺れ・プランの可否・「Claude から」の記録は K-1516 の土台が 1 か所で持つ（P5・P13・D-191.6・D-191.7）。
//   使っている時の 409 は、体の detail を structuredContent に運び、本文に使っている枚数を足す。ログは書かない。
import { COLOR_KEYS, COLOR_NAMES, LEGACY_COLOR_KEYS } from "@kaname/contracts";
import { toResult } from "../gate.js";
import type { ApiCall, ApiReply, McpTool, ToolContext, ToolResult } from "../types.js";

type In = Record<string, unknown>;

/** 色の説明（選べる色 16・鍵と名前。一覧は契約の COLOR_KEYS＝正本の palette:・K-1620） */
const COLOR_DESC = `色（16 色から：${COLOR_KEYS.map((k) => `${k}＝${COLOR_NAMES[k]}`).join("・")}）`;
/** 優先度の色で受ける字：16 色と、今の版だけ前の名前（danger・neutral → 口が red・gray にして保存する） */
const PRIORITY_COLOR_INPUT: string[] = [...COLOR_KEYS, ...Object.keys(LEGACY_COLOR_KEYS)];

/** 入力から欄を除いた新しい物（体に道の id や問いの欄を入れない） */
function rest(input: In, drop: readonly string[]): Record<string, unknown> {
  return Object.fromEntries(Object.entries(input).filter(([k]) => !drop.includes(k)));
}

/** 口の答えを道具の答えに。2xx でなく体に detail（物）が在れば運び、ticket_count が数なら本文に枚数を足す。元の答えは変えない */
function reply(r: ApiReply, ctx: ToolContext): ToolResult {
  const out = toResult(r, ctx.openLink("/"));
  if (r.status >= 200 && r.status < 300) return out;
  const body = r.body;
  const detail = body !== null && typeof body === "object" ? (body as In)["detail"] : undefined;
  if (detail === null || typeof detail !== "object" || Array.isArray(detail)) return out;
  const count = (detail as In)["ticket_count"];
  const [first, ...others] = out.content;
  const content =
    typeof count === "number" && first !== undefined
      ? [{ ...first, text: `${first.text}（使っているチケット：${count} 枚）` }, ...others]
      : out.content;
  return { ...out, content, structuredContent: { ...(out.structuredContent ?? {}), detail } };
}

/** 道の :id と、残りを体に（直す 3 つ。残りが無くても body {}） */
const updateCall = (input: In): ApiCall => ({ params: { id: String(input["id"]) }, body: rest(input, ["id"]) });

/** 道の :id と、move_to・clear（true の時だけ）を問いに（消す 3 つ。体は付けない） */
function deleteCall(input: In): ApiCall {
  const query: Record<string, string> = {};
  if (input["move_to"] !== undefined && input["move_to"] !== null) query["move_to"] = String(input["move_to"]);
  if (input["clear"] === true) query["clear"] = "true";
  const params = { id: String(input["id"]) };
  return Object.keys(query).length > 0 ? { params, query } : { params };
}

export const tools: readonly McpTool[] = [
  {
    name: "list_ticket_stages",
    title: "チケットの状態を読む",
    description:
      "会社のチケットの状態（段）を並びの順に読む。lock が start（未着手）・end（完了）・system（確認中・承認待ち・実行中）の段は名前や消すに制限がある。",
    operationIds: ["listTicketStages"],
    readOnly: true,
    destructive: false,
    group: "settings_read",
    card: null,
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    run: async (_input, api, ctx) => reply(await api("listTicketStages"), ctx),
  },
  {
    name: "create_ticket_stage",
    title: "状態を足す",
    description:
      "状態を 1 つ足す（完了の直前に入る）。名前は 20 字まで・色は 16 色から。作業の段は 8 つまで・同じ名前は足せない。設定の権限が要る。",
    operationIds: ["createTicketStage"],
    readOnly: false,
    destructive: false,
    group: "settings_write",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string", description: "状態の名前（20 字まで）" },
        color_key: {
          type: "string",
          description: COLOR_DESC,
          enum: [...COLOR_KEYS],
        },
      },
      required: ["name", "color_key"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) => reply(await api("createTicketStage", { body: rest(input, []) }), ctx),
  },
  {
    name: "update_ticket_stage",
    title: "状態を直す",
    description: "状態の名前か色を直す。名前は 20 字まで。仕組みの段（確認中・承認待ち・実行中）は色だけ直せる。",
    operationIds: ["updateTicketStage"],
    readOnly: false,
    destructive: false,
    group: "settings_write",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string", description: "状態の id（uuid）" },
        name: { type: "string", description: "状態の名前（20 字まで）" },
        color_key: {
          type: "string",
          description: COLOR_DESC,
          enum: [...COLOR_KEYS],
        },
      },
      required: ["id"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) => reply(await api("updateTicketStage", updateCall(input)), ctx),
  },
  {
    name: "delete_ticket_stage",
    title: "状態を消す",
    description:
      "状態を消す（戻せない）。使っているチケットが在る段・未着手・完了・仕組みの段は消せない（使っている枚数を返す）。",
    operationIds: ["deleteTicketStage"],
    readOnly: false,
    destructive: true,
    group: "settings_write",
    card: null,
    inputSchema: {
      type: "object",
      properties: { id: { type: "string", description: "状態の id（uuid）" } },
      required: ["id"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) => reply(await api("deleteTicketStage", deleteCall(input)), ctx),
  },
  {
    name: "reorder_ticket_stages",
    title: "状態を並べ替える",
    description: "状態の並びを変える。今の全部の段の id を新しい順に渡す。未着手が先頭・完了が最後。",
    operationIds: ["reorderTicketStages"],
    readOnly: false,
    destructive: false,
    group: "settings_write",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        stage_ids: {
          type: "array",
          description: "今の全部の状態の id（uuid）を新しい順に",
          items: { type: "string" },
        },
      },
      required: ["stage_ids"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) => reply(await api("reorderTicketStages", { body: rest(input, []) }), ctx),
  },
  {
    name: "list_ticket_priorities",
    title: "チケットの優先度を読む",
    description: "会社のチケットの優先度を並びの順に読む。設定の権限を持つ人には使っている枚数も返す。",
    operationIds: ["listTicketPriorities"],
    readOnly: true,
    destructive: false,
    group: "settings_read",
    card: null,
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    run: async (_input, api, ctx) => reply(await api("listTicketPriorities"), ctx),
  },
  {
    name: "create_ticket_priority",
    title: "優先度を足す",
    description:
      "優先度を 1 つ足す。名前は 20 字まで・色（16 色から）と印（up2・up・flat・down）を選ぶ・理由を必須にできる。8 つまで。",
    operationIds: ["createTicketPriority"],
    readOnly: false,
    destructive: false,
    group: "settings_write",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string", description: "優先度の名前（20 字まで）" },
        color_key: {
          type: "string",
          description: `${COLOR_DESC}。前の名前 danger・neutral も今の版だけ受ける（red・gray として保存する）`,
          enum: PRIORITY_COLOR_INPUT,
        },
        dir: { type: "string", description: "印（up2・up・flat・down）", enum: ["up2", "up", "flat", "down"] },
        reason_required: { type: "boolean", description: "true で理由を必須にする" },
      },
      required: ["name", "color_key", "dir"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) => reply(await api("createTicketPriority", { body: rest(input, []) }), ctx),
  },
  {
    name: "update_ticket_priority",
    title: "優先度を直す",
    description: "優先度の名前・色・印・理由の必須を直す。既定の段（中）は理由を必須にできない。",
    operationIds: ["updateTicketPriority"],
    readOnly: false,
    destructive: false,
    group: "settings_write",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string", description: "優先度の id（uuid）" },
        name: { type: "string", description: "優先度の名前（20 字まで）" },
        color_key: {
          type: "string",
          description: `${COLOR_DESC}。前の名前 danger・neutral も今の版だけ受ける（red・gray として保存する）`,
          enum: PRIORITY_COLOR_INPUT,
        },
        dir: { type: "string", description: "印（up2・up・flat・down）", enum: ["up2", "up", "flat", "down"] },
        reason_required: { type: "boolean", description: "true で理由を必須にする" },
      },
      required: ["id"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) => reply(await api("updateTicketPriority", updateCall(input)), ctx),
  },
  {
    name: "delete_ticket_priority",
    title: "優先度を消す",
    description:
      "優先度を消す（戻せない）。使っているチケットが在る時は move_to に移す先の優先度の id を渡す。既定の段（中）は消せない。",
    operationIds: ["deleteTicketPriority"],
    readOnly: false,
    destructive: true,
    group: "settings_write",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string", description: "優先度の id（uuid）" },
        move_to: { type: "string", description: "移す先の優先度の id（uuid）" },
      },
      required: ["id"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) => reply(await api("deleteTicketPriority", deleteCall(input)), ctx),
  },
  {
    name: "reorder_ticket_priorities",
    title: "優先度を並べ替える",
    description: "優先度の並びを変える。今の全部の id を新しい順に渡す。",
    operationIds: ["reorderTicketPriorities"],
    readOnly: false,
    destructive: false,
    group: "settings_write",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        priority_ids: {
          type: "array",
          description: "今の全部の優先度の id（uuid）を新しい順に",
          items: { type: "string" },
        },
      },
      required: ["priority_ids"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) => reply(await api("reorderTicketPriorities", { body: rest(input, []) }), ctx),
  },
  {
    name: "list_ticket_milestones",
    title: "チケットのマイルストーンを読む",
    description:
      "会社のマイルストーン（名前・期日・説明）を並びの順に読む。設定の権限を持つ人には使っている枚数も返す。",
    operationIds: ["listTicketMilestones"],
    readOnly: true,
    destructive: false,
    group: "settings_read",
    card: null,
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    run: async (_input, api, ctx) => reply(await api("listTicketMilestones"), ctx),
  },
  {
    name: "create_ticket_milestone",
    title: "マイルストーンを足す",
    description:
      "マイルストーンを 1 つ足す（最後に入る）。名前は 40 字まで・期日は YYYY-MM-DD・説明は 500 字まで・色は 16 色から（無ければ藍）。1 社 200 まで。",
    operationIds: ["createTicketMilestone"],
    readOnly: false,
    destructive: false,
    group: "settings_write",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string", description: "マイルストーンの名前（40 字まで）" },
        due_on: { type: "string", description: "期日（YYYY-MM-DD）" },
        description: { type: "string", description: "説明（500 字まで・null で無し）" },
        color_key: { type: "string", description: `${COLOR_DESC}。無ければ indigo`, enum: [...COLOR_KEYS] },
      },
      required: ["name", "due_on"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) => reply(await api("createTicketMilestone", { body: rest(input, []) }), ctx),
  },
  {
    name: "update_ticket_milestone",
    title: "マイルストーンを直す",
    description: "マイルストーンの名前・期日・説明・色を直す。説明に null を渡すと消える。",
    operationIds: ["updateTicketMilestone"],
    readOnly: false,
    destructive: false,
    group: "settings_write",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string", description: "マイルストーンの id（uuid）" },
        name: { type: "string", description: "マイルストーンの名前（40 字まで）" },
        due_on: { type: "string", description: "期日（YYYY-MM-DD）" },
        description: { type: "string", description: "説明（500 字まで・null で無し）" },
        color_key: { type: "string", description: `${COLOR_DESC}。送らなければ今の色のまま`, enum: [...COLOR_KEYS] },
      },
      required: ["id"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) => reply(await api("updateTicketMilestone", updateCall(input)), ctx),
  },
  {
    name: "delete_ticket_milestone",
    title: "マイルストーンを消す",
    description:
      "マイルストーンを消す（戻せない）。使っているチケットが在る時は、move_to に移す先のマイルストーンの id を渡すか、clear を true にしてマイルストーンを外す。",
    operationIds: ["deleteTicketMilestone"],
    readOnly: false,
    destructive: true,
    group: "settings_write",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string", description: "マイルストーンの id（uuid）" },
        move_to: { type: "string", description: "移す先のマイルストーンの id（uuid）" },
        clear: { type: "boolean", description: "true でマイルストーンを外して消す" },
      },
      required: ["id"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) => reply(await api("deleteTicketMilestone", deleteCall(input)), ctx),
  },
  {
    name: "reorder_ticket_milestones",
    title: "マイルストーンを並べ替える",
    description: "マイルストーンの並びを変える。今の全部の id を新しい順に渡す。",
    operationIds: ["reorderTicketMilestones"],
    readOnly: false,
    destructive: false,
    group: "settings_write",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        milestone_ids: {
          type: "array",
          description: "今の全部のマイルストーンの id（uuid）を新しい順に",
          items: { type: "string" },
        },
      },
      required: ["milestone_ids"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) => reply(await api("reorderTicketMilestones", { body: rest(input, []) }), ctx),
  },
];
