// プランごとの MCP の道具の可否の運営の口 3 本（v1.0.5 K-1517・D-191.7・answer=f2c71ff2f154・b92bf6ebcbad・ce184b1a0f0d・関門 C2）。
//   getOpsMcpPlanCaps     … GET /ops/mcp_plan_caps：opsTx で app.ops_mcp_plan_caps() → 7 欄（groups は TS の定数から足す・DB に名前を持たない）
//   previewOpsMcpPlanCaps … POST /ops/mcp_plan_caps/impact：app.ops_mcp_plan_caps_impact(closed)（何も書かない）
//   updateOpsMcpPlanCaps  … PUT /ops/mcp_plan_caps：app.ops_mcp_plan_caps_set(closed, version, reason)（版で取り合いを止める・鈴・記録・1 取引）
//   入口が ops の印・本人確認の取り直し（保存だけ）・入力の形（422）・上限を先に見る。関数は頭で ops_require（2 層目）。
//   changed → 409 E-OPS-027（detail は { by_name, at }・欄と details は付けない）。知らない断りの言葉 → 503 E-PAGE-003。
//   DB の断りは opsErrorReply（42501 → 403・P0002 → 404・ほか 503）。22023（形の 2 層目）だけこの口で 422 VALIDATION_ERROR に読み替える。
//   ログは場所と SQLSTATE だけ（理由の字・会社の名前を出さない）
import type pg from "pg";
import { MCP_GROUPS, MCP_GROUP_INFO } from "@kaname/billing";
import { kanameError } from "@kaname/errors";
import type { HookArgs, HookReply } from "../../../contract/deps.js";
import { rawBody } from "../../F5/delegate/bridge.js";
import { opsErrorReply, opsTx } from "./db.js";

const WHERE = "mcp-plan-caps";

export interface OpsMcpPlanCapsDeps {
  appPool: pg.Pool;
}

/** 12 のまとまり { key, label, description }（D-191.7 の並び） */
export interface McpGroupRow {
  key: string;
  label: string;
  description: string;
}

type Json = Record<string, unknown>;
interface SetAnswer {
  data?: Json;
  meta?: Json;
  error?: string;
  by_name?: string | null;
  at?: string | null;
}

/** 読む・保存の答えに足す 12 のまとまり（並びは MCP_GROUPS のまま） */
export const mcpGroupRows = (): McpGroupRow[] =>
  MCP_GROUPS.map((key) => ({ key, label: MCP_GROUP_INFO[key].label, description: MCP_GROUP_INFO[key].description }));

/** DB の ⑤ の答え（6 欄）に groups を足して 7 欄にする */
const withGroups = (caps: Json): Json => ({ ...caps, groups: mcpGroupRows() });

const down = (why: string): HookReply => {
  console.error(`[ops] ${WHERE} の DB が失敗した（${why}）`);
  return { status: 503, body: kanameError("E-PAGE-003").toJSON() };
};

const sqlState = (e: unknown): string | null => {
  const code = (e as { code?: unknown } | null)?.code;
  return typeof code === "string" ? code : null;
};

/** DB の断り → 答え。形の 2 層目（22023）だけ 422 に読み替え、ほかは運営の口の共通の読み替え */
function dbReply(e: unknown): HookReply {
  if (sqlState(e) === "22023") {
    console.error(`[ops] ${WHERE} の形の 2 層目が断った（22023）`);
    return { status: 422, body: { error: "validation_failed", code: "VALIDATION_ERROR", details: [] } };
  }
  return opsErrorReply(e, WHERE);
}

/** 表記ゆらぎ（K1517-API-016）：入口は字を NFKC と前後の空白で揃えるので、まとまりの鍵は直す前の体で見る。
 *  鍵は機械の鍵：大文字・前後の空白・全角は 12 の鍵と同じ字でなければ 422（欄 closed） */
const GROUP_SET: ReadonlySet<string> = new Set(MCP_GROUPS);
function badRawGroups(raw: Json): boolean {
  const closed = raw["closed"];
  if (!closed || typeof closed !== "object" || Array.isArray(closed)) return false;
  return Object.values(closed as Json).some(
    (v) => Array.isArray(v) && v.some((g) => typeof g === "string" && !GROUP_SET.has(g)),
  );
}
const groupsReply = (): HookReply => ({
  status: 422,
  body: {
    error: "validation_failed",
    code: "VALIDATION_ERROR",
    details: [{ field: "closed", message: "知らないまとまり" }],
  },
});

/** 関数を 1 回呼び、答えの 1 つ目の欄 v を返す（無ければ null） */
async function callOne<T>(d: OpsMcpPlanCapsDeps, a: HookArgs, sql: string, params: unknown[]): Promise<T | null> {
  return opsTx(d.appPool, a.ctx, async (cl) => (await cl.query<{ v: T | null }>(sql, params)).rows[0]?.v ?? null);
}

export function createGetOpsMcpPlanCaps(d: OpsMcpPlanCapsDeps): (a: HookArgs) => Promise<HookReply> {
  return async (a) => {
    let v: Json | null;
    try {
      v = await callOne<Json>(d, a, "select app.ops_mcp_plan_caps() as v", []);
    } catch (e) {
      return dbReply(e);
    }
    if (!v) return down("empty");
    return { status: 200, body: { data: withGroups(v) } };
  };
}

export function createPreviewOpsMcpPlanCaps(d: OpsMcpPlanCapsDeps): (a: HookArgs) => Promise<HookReply> {
  return async (a) => {
    if (badRawGroups(await rawBody(a))) return groupsReply();
    let v: Json | null;
    try {
      v = await callOne<Json>(d, a, "select app.ops_mcp_plan_caps_impact($1::jsonb) as v", [
        JSON.stringify(a.input["closed"] ?? null),
      ]);
    } catch (e) {
      return dbReply(e);
    }
    if (!v) return down("empty");
    return { status: 200, body: { data: v } };
  };
}

export function createUpdateOpsMcpPlanCaps(d: OpsMcpPlanCapsDeps): (a: HookArgs) => Promise<HookReply> {
  return async (a) => {
    const raw = await rawBody(a);
    if (badRawGroups(raw)) return groupsReply();
    const version = a.input["version"];
    // 理由は打ったまま（中の全角の空白も）DB に渡す：前後の空白は ⑦ が落とす（入口の NFKC で字を変えない）
    const reason = typeof raw["reason"] === "string" ? raw["reason"] : a.input["reason"];
    let r: SetAnswer | null;
    try {
      r = await callOne<SetAnswer>(d, a, "select app.ops_mcp_plan_caps_set($1::jsonb, $2, $3) as v", [
        JSON.stringify(a.input["closed"] ?? null),
        typeof version === "number" ? version : null,
        typeof reason === "string" ? reason : null,
      ]);
    } catch (e) {
      return dbReply(e);
    }
    if (!r) return down("empty");
    if (r.error === "changed") {
      const body: Json = {
        ...kanameError("E-OPS-027").toJSON(),
        detail: { by_name: r.by_name ?? null, at: r.at ?? null },
      };
      return { status: 409, body };
    }
    if (r.error !== undefined || !r.data) return down(/^[a-z_]+$/.test(String(r.error)) ? String(r.error) : "unknown");
    return {
      status: 200,
      body: { data: withGroups(r.data), meta: r.meta ?? { notified_places: 0, notified_people: 0 } },
    };
  };
}
