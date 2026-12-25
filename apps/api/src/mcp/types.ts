// MCP の道具の型（D-191.5・K-1516）。道具の葉（apps/api/src/mcp/tools/<まとまり>.ts）は `export const tools: readonly McpTool[]` を書く。
// まとまりの鍵と名前の正本は K-1517 の @kaname/billing（MCP_GROUPS・MCP_GROUP_INFO）。ここで 2 か所目を持たない。
import { MCP_GROUPS, MCP_GROUP_INFO, type McpGroup } from "@kaname/billing";
import type { Resolved } from "@kaname/auth/resolver";
import type { CardName } from "./cards/uris.js";

export type ToggleGroup = McpGroup;

/** トグルの 12 のまとまり（鍵・名前・並びは MCP_GROUPS から） */
export const TOGGLE_GROUPS: readonly { key: McpGroup; label: string }[] = MCP_GROUPS.map((key) => ({
  key,
  label: MCP_GROUP_INFO[key].label,
}));

export const TOOL_NAME_RE = /^[a-z][a-z0-9_]{2,63}$/;

export interface JsonProp {
  type: "string" | "integer" | "number" | "boolean" | "array" | "object";
  /** 識別子の欄は字「uuid」を書く（checkInput が前後の空白を外し小文字にそろえる・P13） */
  description?: string;
  enum?: readonly (string | number | boolean)[];
  items?: JsonProp;
  /** 物（object）の中の欄。書いた所だけ、入力の確かめ（checkInput）が中まで見る */
  properties?: Record<string, JsonProp>;
  required?: readonly string[];
  additionalProperties?: false;
}

export interface JsonSchema {
  type: "object";
  properties: Record<string, JsonProp>;
  required?: readonly string[];
  additionalProperties?: false;
}

export interface ApiCall {
  params?: Record<string, string>;
  query?: Record<string, string>;
  body?: unknown;
  /** 口に渡す頭は idempotency-key だけ（確かめのカードの二度押しを op.ts の冪等で止める） */
  headers?: { "idempotency-key"?: string };
}

export interface ApiReply {
  status: number;
  body: unknown;
}

export type CallApi = (operationId: string, call?: ApiCall) => Promise<ApiReply>;

export interface ToolResult {
  content: { type: "text"; text: string }[];
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
  _meta?: Record<string, unknown>;
}

export interface SendInit {
  method: "PUT" | "POST";
  headers?: { "content-type"?: string };
  body?: Uint8Array;
}

/** 関門を通す送り（A1）：API の住所の下は同じプロセスのアプリへ・外は関門 C1 */
export type ToolSend = (url: string, init: SendInit) => Promise<ApiReply>;

export interface ToolContext {
  tenantId: string;
  memberId: string;
  clientName: string;
  /** Kaname の画面の住所（P3）。path は "" か "/" で始まる字だけ */
  openLink: (path: string) => string;
  send: ToolSend;
}

export type ToolVisibility = "model" | "app";

export interface McpTool {
  name: string;
  title: string;
  description: string;
  /** 呼ぶ口（先頭が主の口・501 の判定に使う） */
  operationIds: readonly string[];
  readOnly: boolean;
  destructive: boolean;
  group: ToggleGroup;
  card: CardName | null;
  /** 既定 ["model", "app"] */
  visibility?: readonly ToolVisibility[];
  inputSchema: JsonSchema;
  run: (input: Record<string, unknown>, api: CallApi, ctx: ToolContext) => Promise<ToolResult>;
}

export type McpPrincipalState = "member_suspended" | "workspace_stopped" | "workspace_suspended";

/** つなぎの確かめのしかた（K-1601・oauth_grants.confirm_mode）：ask＝毎回確かめる・all＝全部許可（確かめのカードで止めない） */
export type McpConfirmMode = "ask" | "all";

export interface McpPrincipal {
  resolved: Resolved;
  clientId: string;
  clientName: string;
  /** 効かせるのは server.ts の 1 か所だけ（道具の葉は読まない） */
  confirmMode: McpConfirmMode;
  /** 無ければふつう（A6） */
  state?: McpPrincipalState;
}

/** 人の状態（state）があっても通す口（自分の取得だけ・A6） */
export const STATE_OPEN_OPS: ReadonlySet<string> = new Set(["getMe"]);

/** 道具の作りの誤り（申し出ていない口・外の住所・決まりの外の送り）。答えは E-PAGE-003、ログは道具の名前と op だけ */
export class McpToolBug extends Error {
  readonly op: string | null;
  constructor(message: string, op: string | null = null) {
    super(message);
    this.name = "McpToolBug";
    this.op = op;
  }
}

export type McpTokenVerifier = (headers: Headers) => Promise<McpPrincipal | null>;
export type McpPlanCheck = (p: McpPrincipal, group: ToggleGroup) => Promise<boolean>;
export type McpAudit = (
  p: McpPrincipal,
  e: { tool: string; operations: { operation_id: string; status: number }[] },
) => Promise<void>;
export type McpSendOut = (p: McpPrincipal, url: string, init: SendInit) => Promise<ApiReply>;
export type CardLoader = (name: CardName) => Promise<string | null>;
