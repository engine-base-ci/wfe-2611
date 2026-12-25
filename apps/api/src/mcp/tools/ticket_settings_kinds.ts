import type { McpTool } from "../types.js";
// K-1539 MCP の道具 M14a（チケットの設定 1：種別・ひな形の新しい版・追加項目・12 個）。
//   道具は口を中で呼ぶだけ（D-191.5）：役割・権限・値の決まりは口（op.ts）が判定し、道具は判定を持たない。
//   答えは K-1516 の toResult（Kaname の住所は ctx.openLink("/") だけ・決め P3）。識別子は渡されたまま口へ（整えは checkInput・決め P5）。
//   口を呼び直さない（429・503 も 1 回で返す）。送らない欄（undefined）は query・body に付けない。
import { toResult } from "../gate.js";
import { COLOR_KEYS, COLOR_NAMES } from "@kaname/contracts";
import { FIELD_TYPES } from "../../features/F4/ticket-fields/shape.js";

type Input = Record<string, unknown>;
type Run = McpTool["run"];
type CallApi = Parameters<Run>[1];
type ToolContext = Parameters<Run>[2];
type ToolResult = Awaited<ReturnType<Run>>;
type JsonSchema = McpTool["inputSchema"];
type JsonProp = JsonSchema["properties"][string];

const QUERY_KEYS = ["cursor", "limit", "kind_id"] as const;

/** 入力を口の形に分ける：id → params・cursor／limit／kind_id → query（字）・残り → body（送らない欄は付けない） */
function split(input: Input, withBody: boolean): Parameters<CallApi>[1] {
  const given = Object.entries(input).filter(([, v]) => v !== undefined);
  const isQuery = (k: string): boolean => (QUERY_KEYS as readonly string[]).includes(k);
  const params = Object.fromEntries(given.filter(([k]) => k === "id").map(([k, v]) => [k, String(v)]));
  const query = Object.fromEntries(given.filter(([k]) => isQuery(k)).map(([k, v]) => [k, String(v)]));
  const body = Object.fromEntries(given.filter(([k]) => k !== "id" && !isQuery(k)));
  return {
    ...(Object.keys(params).length > 0 ? { params } : {}),
    ...(Object.keys(query).length > 0 ? { query } : {}),
    ...(withBody ? { body } : {}),
  };
}

/** 口を 1 回呼び、答えを道具の答えに写す */
const callOnce = async (
  api: CallApi,
  ctx: ToolContext,
  op: string,
  input: Input,
  withBody: boolean,
): Promise<ToolResult> => toResult(await api(op, split(input, withBody)), ctx.openLink("/"));

const str = (description: string): JsonProp => ({ type: "string", description });
const ids = (description: string): JsonProp => ({ type: "array", description, items: { type: "string" } });
const schema = (properties: Record<string, JsonProp>, required: readonly string[] = []): JsonSchema => ({
  type: "object",
  properties,
  ...(required.length > 0 ? { required } : {}),
  additionalProperties: false,
});
const PAGE = {
  cursor: str("続きを読むときの印（前の答えの meta の続きの印）"),
  limit: { type: "integer", description: "1 回に読む数" } satisfies JsonProp,
};
const KIND_ID = str("種別の id（uuid）");
const colorOf = (what: string): JsonProp => ({
  type: "string",
  description: `${what}（16 色から：${COLOR_KEYS.map((k) => `${k}＝${COLOR_NAMES[k]}`).join("・")}）`,
  enum: [...COLOR_KEYS],
});
const COLOR = colorOf("種別の色");
/** 選ぶ物 1 つ（色は送らなければ、今ある選ぶ物は今の色のまま・新しい選ぶ物は gray） */
const OPTION: JsonProp = {
  type: "object",
  properties: {
    id: str("今ある選ぶ物の id（uuid・新しい選ぶ物には付けない）"),
    name: str("選ぶ物の名前（40 字まで）"),
    color_key: colorOf("選ぶ物の色"),
  },
  required: ["name"],
  additionalProperties: false,
};
const FIELD_TYPE: JsonProp = { type: "string", description: "追加項目の型", enum: [...FIELD_TYPES] };
const FIELD_BODY = {
  name: str("追加項目の名前"),
  field_type: FIELD_TYPE,
  required: { type: "boolean", description: "入力を必須にするか" } satisfies JsonProp,
  description: str("追加項目の説明"),
  options: {
    type: "array",
    description: "選ぶ型の追加項目の選ぶ物（並びの順に出る・色を選べる。色を送らない選ぶ物は今の色のまま）",
    items: OPTION,
  } satisfies JsonProp,
  kind_ids: ids("この追加項目を出す種別の id（uuid）の並び"),
};

export const tools: readonly McpTool[] = [
  {
    name: "list_ticket_kinds",
    title: "チケットの種別を読む",
    description: "チケットの種別を読む",
    operationIds: ["listTicketKinds"],
    readOnly: true,
    destructive: false,
    group: "settings_read",
    card: null,
    inputSchema: schema(PAGE),
    run: (input, api, ctx) => callOnce(api, ctx, "listTicketKinds", input, false),
  },
  {
    name: "create_ticket_kind",
    title: "種別を作る",
    description: "種別を作る",
    operationIds: ["createTicketKind"],
    readOnly: false,
    destructive: false,
    group: "settings_write",
    card: null,
    inputSchema: schema(
      { name: str("種別の名前"), color_key: COLOR, body_template: str("この種別のチケットの本文のひな形") },
      ["name", "color_key"],
    ),
    run: (input, api, ctx) => callOnce(api, ctx, "createTicketKind", input, true),
  },
  {
    name: "update_ticket_kind",
    title: "種別を直す",
    description: "種別を直す",
    operationIds: ["updateTicketKind"],
    readOnly: false,
    destructive: false,
    group: "settings_write",
    card: null,
    inputSchema: schema(
      {
        id: str("直す種別の id（uuid）"),
        name: str("新しい名前"),
        color_key: COLOR,
        body_template: str("新しい本文のひな形"),
      },
      ["id"],
    ),
    run: (input, api, ctx) => callOnce(api, ctx, "updateTicketKind", input, true),
  },
  {
    name: "delete_ticket_kind",
    title: "種別を消す",
    description: "種別を消す",
    operationIds: ["deleteTicketKind"],
    readOnly: false,
    destructive: true,
    group: "settings_write",
    card: null,
    inputSchema: schema({ id: str("消す種別の id（uuid）") }, ["id"]),
    run: (input, api, ctx) => callOnce(api, ctx, "deleteTicketKind", input, false),
  },
  {
    name: "reorder_ticket_kinds",
    title: "種別を並べ替える",
    description: "種別を並べ替える",
    operationIds: ["reorderTicketKinds"],
    readOnly: false,
    destructive: false,
    group: "settings_write",
    card: null,
    inputSchema: schema({ kind_ids: ids("新しい並びの種別の id（uuid）・今の種別を全部") }, ["kind_ids"]),
    run: (input, api, ctx) => callOnce(api, ctx, "reorderTicketKinds", input, true),
  },
  {
    name: "list_kind_template_updates",
    title: "届いたひな形の新しい版と差を読む",
    description: "届いたひな形の新しい版と差を読む",
    operationIds: ["listKindTemplateUpdates"],
    readOnly: true,
    destructive: false,
    group: "settings_read",
    card: null,
    inputSchema: schema(PAGE),
    run: (input, api, ctx) => callOnce(api, ctx, "listKindTemplateUpdates", input, false),
  },
  {
    name: "apply_kind_template_update",
    title: "ひな形の新しい版を取り込む",
    description: "ひな形の新しい版を取り込む",
    operationIds: ["applyKindTemplateUpdate"],
    readOnly: false,
    destructive: true,
    group: "settings_write",
    card: null,
    inputSchema: schema(
      {
        id: str("取り込む版の id（uuid）"),
        choice: {
          type: "string",
          description: "change＝新しい版に置き換える・keep＝今のひな形のままにする",
          enum: ["change", "keep"],
        },
      },
      ["id", "choice"],
    ),
    run: (input, api, ctx) => callOnce(api, ctx, "applyKindTemplateUpdate", input, true),
  },
  {
    name: "list_ticket_fields",
    title: "追加項目を読む",
    description: "追加項目を読む（種別を渡せばその種別で出す物・渡さなければ全部＝管理者）",
    operationIds: ["listTicketFields", "listTicketFieldMaster"],
    readOnly: true,
    destructive: false,
    group: "settings_read",
    card: null,
    inputSchema: schema({ kind_id: KIND_ID, ...PAGE }),
    run: (input, api, ctx) =>
      callOnce(api, ctx, input["kind_id"] === undefined ? "listTicketFieldMaster" : "listTicketFields", input, false),
  },
  {
    name: "create_ticket_field",
    title: "追加項目を作る",
    description: "追加項目を作る",
    operationIds: ["createTicketField"],
    readOnly: false,
    destructive: false,
    group: "settings_write",
    card: null,
    inputSchema: schema(FIELD_BODY, ["name", "field_type", "kind_ids"]),
    run: (input, api, ctx) => callOnce(api, ctx, "createTicketField", input, true),
  },
  {
    name: "update_ticket_field",
    title: "追加項目を直す",
    description: "追加項目を直す",
    operationIds: ["updateTicketField"],
    readOnly: false,
    destructive: false,
    group: "settings_write",
    card: null,
    inputSchema: schema({ id: str("直す追加項目の id（uuid）"), ...FIELD_BODY }, ["id"]),
    run: (input, api, ctx) => callOnce(api, ctx, "updateTicketField", input, true),
  },
  {
    name: "delete_ticket_field",
    title: "追加項目を消す",
    description: "追加項目を消す（入っている値も見えなくなる）",
    operationIds: ["deleteTicketField"],
    readOnly: false,
    destructive: true,
    group: "settings_write",
    card: null,
    inputSchema: schema({ id: str("消す追加項目の id（uuid）") }, ["id"]),
    run: (input, api, ctx) => callOnce(api, ctx, "deleteTicketField", input, false),
  },
  {
    name: "reorder_ticket_fields",
    title: "追加項目を並べ替える",
    description: "追加項目を並べ替える",
    operationIds: ["reorderTicketFields"],
    readOnly: false,
    destructive: false,
    group: "settings_write",
    card: null,
    inputSchema: schema({ field_ids: ids("新しい並びの追加項目の id（uuid）・今の追加項目を全部") }, ["field_ids"]),
    run: (input, api, ctx) => callOnce(api, ctx, "reorderTicketFields", input, true),
  },
];
