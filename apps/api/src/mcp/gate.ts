// MCP の道具の集めと止め・口の答え → 道具の答え・「本人（Claude から）」の記録（K-1516・D-191.5・D-191.6）。
// 道具の判定（役割・権限・行の守り）は中の入口 op.ts の 1 か所。ここは型の決まりを起動で止め、口の答えを写すだけ。
import type pg from "pg";
import { ENDPOINTS, isUuid, type EndpointDef } from "@kaname/contracts";
import { withTenant } from "@kaname/db/context";
import type { Repository, TableName } from "@kaname/db/repository";
import type { Hook } from "../contract/deps.js";
import { CARD_NAMES } from "./cards/uris.js";
import {
  TOGGLE_GROUPS,
  TOOL_NAME_RE,
  type JsonProp,
  type JsonSchema,
  type McpAudit,
  type McpTool,
  type ToolResult,
} from "./types.js";

const BY_OP: ReadonlyMap<string, EndpointDef> = new Map(ENDPOINTS.map((e) => [e.operationId, e]));

export const endpointOf = (op: string): EndpointDef | undefined => BY_OP.get(op);

/** 書かない POST（読むだけの道具が呼んでよい・mcp-tools.md の「書かない」・P12） */
export const READ_ONLY_POSTS: ReadonlySet<string> = new Set(["findSimilarKnowledge", "lintTestSpecs"]);

const GROUP_KEYS: ReadonlySet<string> = new Set(TOGGLE_GROUPS.map((g) => g.key));

function toolProblem(t: McpTool): string | null {
  if (!TOOL_NAME_RE.test(t.name)) return "名前の形が決まり（^[a-z][a-z0-9_]{2,63}$）に合わない";
  if (!t.operationIds.length) return "口が無い（operationIds が空）";
  for (const op of t.operationIds) {
    const e = BY_OP.get(op);
    if (!e) return `契約に無い口 ${op}`;
    if (e.auth !== "member") return `社内の人の口でない ${op}（auth ${e.auth}）`;
    if (e.perm.stepUp === "always") return `本人確認 always の口 ${op}（MCP の中では取り直せない）`;
  }
  if (!GROUP_KEYS.has(t.group)) return `まとまり ${String(t.group)} は 12 の中に無い`;
  if (t.card !== null && !(CARD_NAMES as readonly string[]).includes(t.card))
    return `カード ${String(t.card)} は 5 枚の中に無い`;
  if (t.readOnly) {
    if (t.destructive) return "読むだけの道具が戻せない（destructive）";
    const writes = t.operationIds.find((op) => BY_OP.get(op)!.method !== "GET" && !READ_ONLY_POSTS.has(op));
    if (writes) return `読むだけの道具が書く口 ${writes} を持つ`;
  }
  return null;
}

/** 道具のまとまり（ファイルごとの並び）を名前の Map に。決まりに合わない道具があれば起動で止める */
export function buildRegistry(modules: readonly (readonly McpTool[])[]): ReadonlyMap<string, McpTool> {
  const map = new Map<string, McpTool>();
  for (const t of modules.flat()) {
    const bad = toolProblem(t);
    if (bad) throw new Error(`[mcp] 道具 ${t.name} の${bad}`);
    if (map.has(t.name)) throw new Error(`[mcp] 道具の名前が重なる：${t.name}`);
    map.set(t.name, t);
  }
  return map;
}

/** 口を作ってあるか（op.ts の 3.5 と同じ判定：hooks に振る舞いが在るか、表の素の読み書き） */
export function implementedBy(hooks: Readonly<Record<string, Hook>>, repo: Repository): (op: string) => boolean {
  return (op) => {
    const def = BY_OP.get(op);
    if (!def) return false;
    return !!hooks[op] || (def.generic && repo.hasColumn(def.table as TableName, "id"));
  };
}

/** 道具の答えの文（ユーザーに見える字）。3 つの止めは errors.json の message のまま（A6） */
export const MSG = {
  unauthorized: "Kaname へのつなぎが切れました。Claude の設定から Kaname をつなぎ直してください",
  stepUp: (web: string) => `この操作は Kaname で本人確認を取り直してから行ってください：${web}`,
  terms: (web: string) => `Kaname で新しい利用規約に同意してから、もう一度お試しください：${web}`,
  mfa: (web: string) => `Kaname でパスキーか 2 段階の確認を付けてから、もう一度お試しください：${web}`,
  memberSuspended: "このアカウントは、いま止められています。ワークスペースの管理者に聞いてください",
  workspaceSuspended:
    "このワークスペースは、いま止められています。データは残っています。管理者か運営に連絡してください",
  workspaceStopped: "このワークスペースは止められています",
  forbidden: "この操作をする権限がありません",
  notFound: "見つかりません（消されたか、見る権限がありません）",
  badInput: "入力を受け付けられませんでした",
  rateLimited: "混み合っています。1 分ほど待ってからもう一度お試しください",
  failed: (codeOrStatus: string) =>
    `Kaname で問題が起きました。少し待ってからもう一度お試しください（${codeOrStatus}）`,
  planClosed: (label: string) => `いまのプランでは使えません（${label}）`,
  fixInput: (items: readonly string[]) => `入力を直してください：${items.join("、")}`,
  truncated: "…（長いので省略。全部は structuredContent に）",
} as const;

export const TEXT_LIMIT = 24000;

/** 画面の住所の元（末尾の / を外す） */
export const webRoot = (webBaseUrl: string): string => webBaseUrl.replace(/\/+$/, "");

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

function inputMessage(body: Record<string, unknown>): string {
  const head = typeof body["message"] === "string" && body["message"] ? body["message"] : MSG.badInput;
  const details = Array.isArray(body["details"]) ? body["details"].filter(isRecord) : [];
  if (!details.length) return head;
  return `${head}（${details.map((d) => `${String(d["field"] ?? "")}：${String(d["message"] ?? "")}`).join("、")}）`;
}

function errorText(status: number, code: string | null, body: Record<string, unknown>, web: string): string {
  if (status === 401) return MSG.unauthorized;
  if (status === 403) {
    if (code === "STEP_UP_REQUIRED") return MSG.stepUp(web);
    if (code === "E-AUTH-010") return MSG.terms(web);
    if (code === "MFA_REQUIRED") return MSG.mfa(web);
    if (code === "E-AUTH-011") return MSG.memberSuspended;
    if (code === "E-AUTH-012") return MSG.workspaceSuspended;
    if (code === "E-OPS-007") return MSG.workspaceStopped;
    return MSG.forbidden;
  }
  if (status === 404) return MSG.notFound;
  if (status === 400 || status === 409 || status === 422) return inputMessage(body);
  if (status === 429) return MSG.rateLimited;
  return MSG.failed(code ?? String(status));
}

/** 口の答え → 道具の答え */
export function toResult(reply: { status: number; body: unknown }, webBaseUrl: string): ToolResult {
  const { status, body } = reply;
  if (status >= 200 && status < 300) {
    const structuredContent = isRecord(body) ? body : { data: body };
    const json = JSON.stringify(structuredContent);
    const text = json.length > TEXT_LIMIT ? json.slice(0, TEXT_LIMIT) + MSG.truncated : json;
    return { content: [{ type: "text", text }], structuredContent, isError: false };
  }
  const b = isRecord(body) ? body : {};
  const code = typeof b["code"] === "string" ? b["code"] : null;
  const web = `${webRoot(webBaseUrl)}/`;
  return {
    content: [{ type: "text", text: errorText(status, code, b, web) }],
    structuredContent: { status, code },
    isError: true,
  };
}

const AUDIT_SQL = "select app.record_audit('mcp.tool_call', 'mcp_tool', $1, null, $2::jsonb)";

/** 「本人（Claude から）」の記録（D-191.6・関門 C2）。payload に入力の字は入れない */
export function recordAudit(appPool: pg.Pool): McpAudit {
  return async (p, e) => {
    const payload = { via: "claude", client_id: p.clientId, client_name: p.clientName, operations: e.operations };
    await withTenant(appPool, p.resolved.ctx, (c) => c.query(AUDIT_SQL, [e.tool, JSON.stringify(payload)]));
  };
}

/** 入力の確かめ（inputSchema・物か・必須・型・enum・知らない欄）。誤りは「<欄>（<訳>）」の並び */
export const checkInput = (schema: JsonSchema, args: Record<string, unknown>): string[] => fieldProblems(schema, args);

/** 物 1 つの中の欄の誤り（入力の全体と、並びの中の物で同じ決まり） */
function fieldProblems(
  schema: Pick<JsonProp, "required" | "additionalProperties"> & { properties: Record<string, JsonProp> },
  args: Record<string, unknown>,
): string[] {
  const errs: string[] = [];
  const props = schema.properties;
  for (const key of schema.required ?? []) {
    if (args[key] === undefined || args[key] === null) errs.push(`${key}（必須）`);
  }
  for (const [key, v] of Object.entries(args)) {
    const prop = props[key];
    if (!prop) {
      if (schema.additionalProperties === false) errs.push(`${key}（知らない欄）`);
      continue;
    }
    if (v === null || v === undefined) continue;
    const bad = propProblem(prop, v);
    if (bad) errs.push(`${key}（${bad}）`);
  }
  return errs;
}

const TYPE_NAMES: Readonly<Record<JsonProp["type"], string>> = {
  string: "字",
  integer: "整数",
  number: "数",
  boolean: "真偽",
  array: "並び",
  object: "物",
};

function typeOk(type: JsonProp["type"], v: unknown): boolean {
  switch (type) {
    case "string":
      return typeof v === "string";
    case "integer":
      return typeof v === "number" && Number.isInteger(v);
    case "number":
      return typeof v === "number" && Number.isFinite(v);
    case "boolean":
      return typeof v === "boolean";
    case "array":
      return Array.isArray(v);
    case "object":
      return isRecord(v);
  }
}

function propProblem(prop: JsonProp, v: unknown): string | null {
  if (!typeOk(prop.type, v)) return `${TYPE_NAMES[prop.type]}で入れてください`;
  if (prop.enum && !prop.enum.includes(v as string | number | boolean))
    return `${prop.enum.join("・")} のどれかで入れてください`;
  if (prop.type === "array" && prop.items) {
    const items = prop.items;
    const i = (v as unknown[]).findIndex((x) => propProblem(items, x) !== null);
    if (i >= 0) return `${i + 1} 番目：${propProblem(items, (v as unknown[])[i])}`;
  }
  if (prop.type === "object" && prop.properties) {
    const inner = fieldProblems({ ...prop, properties: prop.properties }, v as Record<string, unknown>);
    if (inner.length) return inner.join("・");
  }
  return null;
}

const UUID_MARK = /uuid/i;

/** 識別子の欄（description に「uuid」）を前後の空白を外して確かめ、小文字にそろえる（P5・P13）。合わない欄の名前を返す */
export function normalizeIds(
  schema: JsonSchema,
  args: Record<string, unknown>,
): { ok: true; input: Record<string, unknown> } | { ok: false; fields: string[] } {
  const fields: string[] = [];
  const out: Record<string, unknown> = { ...args };
  const one = (v: unknown): string | null => {
    if (typeof v !== "string") return null;
    const t = v.trim();
    return isUuid(t) ? t.toLowerCase() : null;
  };
  for (const [key, prop] of Object.entries(schema.properties)) {
    const v = args[key];
    if (v === undefined || v === null) continue;
    if (prop.type === "string" && UUID_MARK.test(prop.description ?? "")) {
      const id = one(v);
      if (id === null) fields.push(key);
      else out[key] = id;
    } else if (
      prop.type === "array" &&
      Array.isArray(v) &&
      (UUID_MARK.test(prop.description ?? "") || UUID_MARK.test(prop.items?.description ?? ""))
    ) {
      const ids = v.map(one);
      if (ids.some((x) => x === null)) fields.push(key);
      else out[key] = ids;
    }
  }
  return fields.length ? { ok: false, fields } : { ok: true, input: out };
}
