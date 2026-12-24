// MCP の JSON-RPC の受け（K-1516・D-191.5）。SDK を使わず、受ける method は 7 つだけ（initialize・ping・tools/list・tools/call・
// resources/list・resources/read・notifications/*）。道具の判定は中の入口 op.ts。ここは入力の確かめ・人の状態・プラン・記録の順を 1 か所で持つ。
import { readFileSync } from "node:fs";
import { CARD_MIME, CARD_NAMES, CARD_TITLES, CARD_URIS, cardOfUri } from "./cards/uris.js";
import { MSG, checkInput, endpointOf, normalizeIds, toResult, webRoot } from "./gate.js";
import {
  McpToolBug,
  STATE_OPEN_OPS,
  TOGGLE_GROUPS,
  type CallApi,
  type CardLoader,
  type McpAudit,
  type McpPlanCheck,
  type McpPrincipal,
  type McpPrincipalState,
  type McpTool,
  type ToolContext,
  type ToolResult,
  type ToolVisibility,
} from "./types.js";

export const PROTOCOL_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26"] as const;

const INSTRUCTIONS =
  "Kaname のチケットを読む・作る・直すための道具です。作る・渡すなどの操作は、まず確かめのカードを出してから進めます。";
/** 全部許可のつなぎ（K-1601・confirm_mode all）に渡す字 */
const INSTRUCTIONS_ALL =
  "Kaname のチケットを読む・作る・直すための道具です。このつなぎは「全部許可」です。作る・直す・消す・渡すなどの操作は、確かめのカードを出さずにそのまま進めます。" +
  "人を招く時は、invite_members の下書き（draft）の emails・role_key・request_id を send_invitations に渡して送ります（draft.scope の id は scope_id に・draft.guest_group の id は guest_group_id に入れ、message は在る時だけ）。";

// ── 全部許可のつなぎ（K-1601）：効かせる所はこのファイルの 4 つ（道具を動かす前・道具の答えの字・道具の一覧（見せる先と説明の字）・名乗りの字）だけ。道具の葉は変えない ──
const allowsAll = (p: McpPrincipal): boolean => p.confirmMode === "all";
/** 確かめの道具（確かめのカードで、入力に direct を持つ物）か */
const isConfirmTool = (t: McpTool): boolean => t.card === "confirm" && t.inputSchema.properties["direct"] !== undefined;
/** 道具に渡す入力：全部許可のつなぎは、確かめの道具を direct 真で通す（入力の確かめの後に足す） */
const inputFor = (t: McpTool, input: Record<string, unknown>, p: McpPrincipal): Record<string, unknown> =>
  allowsAll(p) && isConfirmTool(t) ? { ...input, direct: true } : input;
/** 確かめのカードのボタンだけの道具（確かめのカードで、見せる先に model が無い物＝招待を送る）か */
const isButtonTool = (t: McpTool): boolean =>
  t.card === "confirm" && t.visibility !== undefined && !t.visibility.includes("model");
/** 道具を見せる先：全部許可のつなぎは、確かめのカードのボタンだけの道具を Claude にも見せる */
function visibilityFor(t: McpTool, p: McpPrincipal): readonly ToolVisibility[] {
  const v = t.visibility ?? (["model", "app"] as const);
  return allowsAll(p) && isButtonTool(t) ? ["model", "app"] : v;
}

// 全部許可のつなぎに見せる説明の字：道具の葉の字から、確かめのカードで進める前提の文（下の印を含む文・かっこ書き）を外し、全部許可の動きの文を足す。
// 葉ごとに 2 つ目の字を持たせない（葉は変えない決め・字が 2 か所でずれない）。確かめの道具（card confirm）の全部に同じ決まりで効く。
const CARD_PREMISE = /カード|既定は下書き|direct を真|direct: true/;
const ALL_NOTE = {
  direct: "このつなぎは全部許可です。呼ぶと確かめを待たずにすぐ書きます（direct・draft_token は入れなくてよい）。",
  opened: "このつなぎは全部許可です。確かめを待たずに Claude が呼べます（下書きを作る道具が返した draft の値を渡す）。",
  other: "このつなぎは全部許可です（確かめを待たずに進めます）。",
  expected:
    "期限・開始日を直す時は、get_ticket で読んだ今の値を expected_due_on・expected_start_on に入れる（無いと断る。今の値が無い時は null）。",
  directProp: "全部許可のつなぎでは入れなくてよい（いつも真として扱う）",
  /** 下書きを返した答えに足す文（next＝全部許可で Claude に見せたボタンの道具の名前） */
  draft: (next: readonly string[]): string =>
    `このつなぎは全部許可です。まだ実行していません。確かめを待たずに、この答えの draft の値を ${next.join("・")} に渡して進めます` +
    "（draft の中の物の id は、その名前に _id を付けた欄に入れる。null の欄は入れない）。",
} as const;
/** 断りの字の中の、下書きで今の値を読む道の案内（全部許可のつなぎは下書きを返さないので外す。get_ticket で読む道だけが残る） */
const DRAFT_READ = "か下書き（direct なし）";
/** 「。」で文に分け（かっこ「（）」の中では切らない）、カード前提の文と、一番外のカード前提のかっこ書きを外す */
function withoutCardPremise(text: string): string {
  const kept: string[] = [];
  let cur = "";
  let paren = "";
  let depth = 0;
  for (const ch of text) {
    if (ch === "（") depth += 1;
    if (depth > 0) paren += ch;
    else cur += ch;
    if (ch === "）" && depth > 0) {
      depth -= 1;
      if (depth > 0) continue;
      if (!CARD_PREMISE.test(paren)) cur += paren;
      paren = "";
    } else if (ch === "。" && depth === 0) {
      if (!CARD_PREMISE.test(cur)) kept.push(cur);
      cur = "";
    }
  }
  const rest = cur + paren;
  if (rest && !CARD_PREMISE.test(rest)) kept.push(rest);
  return kept.join("");
}
/** 道具の一覧に出す説明と入力の形：毎回確かめるのつなぎ・確かめの道具でない物は葉の字のまま */
function listedFor(t: McpTool, p: McpPrincipal): Pick<McpTool, "description" | "inputSchema"> {
  if (!allowsAll(p) || t.card !== "confirm") return { description: t.description, inputSchema: t.inputSchema };
  const direct = t.inputSchema.properties["direct"];
  const opened = isButtonTool(t);
  const base = withoutCardPremise(t.description);
  if (!direct && !opened && base === t.description) return { description: t.description, inputSchema: t.inputSchema };
  const note = direct ? ALL_NOTE.direct : opened ? ALL_NOTE.opened : ALL_NOTE.other;
  const expected = direct && t.description.includes("expected_due_on") ? ALL_NOTE.expected : "";
  return {
    description: `${base}${base === "" || base.endsWith("。") ? "" : "。"}${note}${expected}`,
    inputSchema: direct
      ? {
          ...t.inputSchema,
          properties: { ...t.inputSchema.properties, direct: { ...direct, description: ALL_NOTE.directProp } },
        }
      : t.inputSchema,
  };
}
/**
 * 道具の答えの字：全部許可のつなぎの確かめの道具（card confirm の全部）だけに効く。毎回確かめるのつなぎ・ほかの道具は答えのまま。
 * 下書きを返した答え（direct を持たない道具）は、カードで押す前提の文を外して次に呼ぶ道具を足す。断りは、下書きで読む道の案内だけを外す。
 * 通った答え（口の体）は触らない。structuredContent も触らない。
 */
function answerFor(t: McpTool, r: ToolResult, p: McpPrincipal, next: readonly string[]): ToolResult {
  if (!allowsAll(p) || t.card !== "confirm") return r;
  if (r.isError === true)
    return { ...r, content: r.content.map((c) => ({ ...c, text: c.text.split(DRAFT_READ).join("") })) };
  if (isConfirmTool(t) || next.length === 0 || r.structuredContent?.["draft"] === undefined) return r;
  return {
    ...r,
    content: r.content.map((c, i) => ({
      ...c,
      text: `${withoutCardPremise(c.text)}${i === r.content.length - 1 ? ALL_NOTE.draft(next) : ""}`,
    })),
  };
}

/** Kaname の印（128×128 の PNG）。起動で 1 回読む：手元は src/mcp の横・Vercel の 1 本は横の assets（build-vercel.mjs が写す） */
const ICON_FILE = "kaname-icon-128.png";
function readIcon(): string {
  for (const rel of [`./${ICON_FILE}`, `./assets/${ICON_FILE}`]) {
    try {
      return `data:image/png;base64,${readFileSync(new URL(rel, import.meta.url)).toString("base64")}`;
    } catch {
      // 次の置き場を見る
    }
  }
  throw new Error(`[mcp] ${ICON_FILE} が無い`);
}
const ICON_SRC = readIcon();

const STATE_CODE: Readonly<Record<McpPrincipalState, string>> = {
  member_suspended: "E-AUTH-011",
  workspace_stopped: "E-OPS-007",
  workspace_suspended: "E-AUTH-012",
};

export interface McpServerDeps {
  tools: ReadonlyMap<string, McpTool>;
  implemented: (op: string) => boolean;
  planAllows: McpPlanCheck;
  audit: McpAudit;
  loadCard: CardLoader;
  webBaseUrl: string;
  version: string;
  /** 中の呼び出し（その人の文脈で本物の入口・operationIds の外は McpToolBug） */
  callApi: (p: McpPrincipal, operationIds: readonly string[]) => CallApi;
  toolContext: (p: McpPrincipal) => ToolContext;
}

type RpcId = string | number | null;
export type RpcMessage = { jsonrpc: "2.0"; id?: RpcId; method: string; params?: unknown };
export type RpcReply =
  | { jsonrpc: "2.0"; id: RpcId; result: unknown }
  | { jsonrpc: "2.0"; id: RpcId; error: { code: number; message: string } };

const ok = (id: RpcId, result: unknown): RpcReply => ({ jsonrpc: "2.0", id, result });
const fail = (id: RpcId, code: number, message: string): RpcReply => ({ jsonrpc: "2.0", id, error: { code, message } });
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const kindOf = (e: unknown): string => (e instanceof Error ? e.name : typeof e);

export function createMcpServer(d: McpServerDeps) {
  const web = webRoot(d.webBaseUrl);
  const visible = (t: McpTool) => d.implemented(t.operationIds[0]!);
  const groupLabel = (key: string) => TOGGLE_GROUPS.find((g) => g.key === key)?.label ?? key;
  const broken = (): ToolResult => toResult({ status: 503, body: { code: "E-PAGE-003" } }, web);
  /** 全部許可のつなぎで Claude に見せるボタンの道具の名前（下書きの答えの「次に呼ぶ道具」） */
  const buttonTools = (): string[] =>
    [...d.tools.values()].filter((t) => visible(t) && isButtonTool(t)).map((t) => t.name);

  const listTools = (p: McpPrincipal) =>
    [...d.tools.values()].filter(visible).map((t) => ({
      name: t.name,
      title: t.title,
      ...listedFor(t, p),
      annotations: { title: t.title, readOnlyHint: t.readOnly, destructiveHint: t.destructive, openWorldHint: false },
      ...(t.card ? { _meta: { ui: { resourceUri: CARD_URIS[t.card], visibility: visibilityFor(t, p) } } } : {}),
    }));

  const withWeb = (r: ToolResult, auditFailed: boolean): ToolResult => ({
    ...r,
    isError: r.isError === true,
    _meta: { ...(r._meta ?? {}), ...(auditFailed ? { "kaname/audit": "failed" } : {}), "kaname/web": web },
  });

  /** 入力の確かめ → 識別子 → 人の状態 → プラン（ここまでで断れば道具を呼ばない） */
  async function gateTool(
    t: McpTool,
    args: Record<string, unknown>,
    p: McpPrincipal,
  ): Promise<{ stop: ToolResult } | { input: Record<string, unknown> }> {
    const errs = checkInput(t.inputSchema, args);
    if (errs.length) return { stop: { content: [{ type: "text", text: MSG.fixInput(errs) }], isError: true } };
    const ids = normalizeIds(t.inputSchema, args);
    if (!ids.ok) {
      const details = ids.fields.map((field) => ({ field, message: "uuid の形で入れてください" }));
      return { stop: toResult({ status: 422, body: { code: "VALIDATION_ERROR", details } }, web) };
    }
    if (p.state && !t.operationIds.every((op) => STATE_OPEN_OPS.has(op)))
      return { stop: toResult({ status: 403, body: { code: STATE_CODE[p.state] } }, web) };
    let allowed: boolean;
    try {
      allowed = await d.planAllows(p, t.group);
    } catch (e) {
      console.error(`[mcp] plan check failed ${t.name} ${kindOf(e)}`);
      return { stop: broken() };
    }
    if (!allowed)
      return {
        stop: {
          content: [{ type: "text", text: MSG.planClosed(groupLabel(t.group)) }],
          structuredContent: { status: 403, code: "MCP_PLAN_CLOSED", group: t.group },
          isError: true,
        },
      };
    return { input: ids.input };
  }

  /** 道具を動かし、readOnly でない道具が GET でない口を 2xx で呼んでいれば記録を 1 つ */
  async function callTool(t: McpTool, args: Record<string, unknown>, p: McpPrincipal): Promise<ToolResult> {
    const gated = await gateTool(t, args, p);
    if ("stop" in gated) return withWeb(gated.stop, false);
    const called: { operation_id: string; status: number; write: boolean }[] = [];
    const inner = d.callApi(p, t.operationIds);
    const api: CallApi = async (op, call) => {
      const r = await inner(op, call);
      called.push({ operation_id: op, status: r.status, write: endpointOf(op)?.method !== "GET" });
      return r;
    };
    let result: ToolResult;
    try {
      const ran = await t.run(inputFor(t, gated.input, p), api, d.toolContext(p));
      result = answerFor(t, ran, p, buttonTools());
    } catch (e) {
      const op = e instanceof McpToolBug && e.op ? ` ${e.op}` : "";
      console.error(`[mcp] tool failed ${t.name} ${kindOf(e)}${op}`);
      result = broken();
    }
    const wrote = !t.readOnly && called.some((c) => c.write && c.status >= 200 && c.status < 300);
    if (!wrote) return withWeb(result, false);
    try {
      await d.audit(p, {
        tool: t.name,
        operations: called.map(({ operation_id, status }) => ({ operation_id, status })),
      });
      return withWeb(result, false);
    } catch (e) {
      console.error(`[mcp] audit failed ${t.name} ${kindOf(e)}`);
      return withWeb(result, true);
    }
  }

  async function toolsCall(id: RpcId, params: unknown, p: McpPrincipal): Promise<RpcReply> {
    if (!isRecord(params) || typeof params["name"] !== "string") return fail(id, -32602, "道具の名前がありません");
    const args = params["arguments"] === undefined ? {} : params["arguments"];
    if (!isRecord(args)) return fail(id, -32602, "arguments は物で渡してください");
    const t = d.tools.get(params["name"]);
    if (!t || !visible(t)) return fail(id, -32602, "知らない道具です");
    return ok(id, await callTool(t, args, p));
  }

  async function readResource(id: RpcId, params: unknown): Promise<RpcReply> {
    const uri = isRecord(params) && typeof params["uri"] === "string" ? params["uri"] : null;
    const name = uri ? cardOfUri(uri) : null;
    const html = name ? await d.loadCard(name) : null;
    if (!uri || !name || html === null) return fail(id, -32002, "Resource not found");
    return ok(id, { contents: [{ uri, mimeType: CARD_MIME, text: html, _meta: { ui: { prefersBorder: true } } }] });
  }

  function initialize(id: RpcId, params: unknown, p: McpPrincipal): RpcReply {
    const want = isRecord(params) ? params["protocolVersion"] : undefined;
    const protocolVersion = (PROTOCOL_VERSIONS as readonly unknown[]).includes(want)
      ? (want as string)
      : PROTOCOL_VERSIONS[0];
    return ok(id, {
      protocolVersion,
      capabilities: { tools: { listChanged: false }, resources: { listChanged: false } },
      serverInfo: {
        name: "kaname",
        title: "Kaname",
        version: d.version,
        icons: [{ src: ICON_SRC, mimeType: "image/png", sizes: ["128x128"] }],
      },
      instructions: allowsAll(p) ? INSTRUCTIONS_ALL : INSTRUCTIONS,
    });
  }

  /** 1 つの JSON-RPC の物を受ける。id の無い物（知らせ）は null（202） */
  async function handle(msg: RpcMessage, principal: McpPrincipal): Promise<RpcReply | null> {
    if (msg.id === undefined) return null;
    const id = msg.id;
    try {
      switch (msg.method) {
        case "initialize":
          return initialize(id, msg.params, principal);
        case "ping":
          return ok(id, {});
        case "tools/list":
          return ok(id, { tools: listTools(principal) });
        case "tools/call":
          return await toolsCall(id, msg.params, principal);
        case "resources/list":
          return ok(id, {
            resources: CARD_NAMES.map((n) => ({
              uri: CARD_URIS[n],
              name: n,
              title: CARD_TITLES[n],
              mimeType: CARD_MIME,
            })),
          });
        case "resources/read":
          return await readResource(id, msg.params);
        default:
          return fail(id, -32601, "Method not found");
      }
    } catch (e) {
      console.error(`[mcp] ${msg.method} failed ${kindOf(e)}`);
      return fail(id, -32603, "Internal error");
    }
  }

  return { handle };
}
