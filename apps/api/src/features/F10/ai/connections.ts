// つないだ AI の口（K-1524・D-191.8）：listMyAiConnections・revokeMyAiConnection（本人）／listAiConnections・revokeAiConnection（管理者）。
//   入口（op.ts）が先に確かめる：ログイン・権限の言葉（self／admin）・道の id の形（uuid でなければ 422）。
//   口は DB の関数（K-1514 の migration）を withTenant の中で 1 回ずつ呼ぶだけ。判定（同じログインの人か・管理者か・今の会社か・生きているか）は DB の 2 層目。
//   取り消しの書き込み（つなぎの失効・安全の記録・鈴・記録）は関数の中の 1 つの取引で、どれかが落ちれば全部戻る。
//   答え：無い・取り消し済み・ほかの人／ほかの会社は同じ 404（言い分けない）・管理者でない（42501）は 403・DB が落ちたら 503 E-PAGE-003
import type pg from "pg";
import { withTenant } from "@kaname/db/context";
import { kanameError } from "@kaname/errors";
import type { HookArgs, HookReply } from "../../../contract/deps.js";

export interface AiConnectionsDeps {
  appPool: pg.Pool;
}

/** 口の答えの 1 つのつなぎ（鍵ちょうど 7・confirm_mode は K-1601）。管理者の一覧は member を足す（鍵ちょうど 8） */
export interface Conn {
  id: string;
  client: { name: string; host: string; kind: string };
  workspace: { id: string; name: string };
  created_at: string;
  last_used_at: string | null;
  working: boolean;
  /** つなぎの確かめのしかた（K-1601）：ask＝毎回確かめる・all＝全部許可。知らない値は ask */
  confirm_mode: "ask" | "all";
  member?: { id: string; name: string; mine: boolean };
}

const NOT_FOUND: HookReply = { status: 404, body: { error: "not_found", code: "NOT_FOUND" } };
const FORBIDDEN: HookReply = { status: 403, body: { error: "forbidden", code: "FORBIDDEN" } };
const unavailable = (): HookReply => ({ status: 503, body: kanameError("E-PAGE-003").toJSON() });
const REVOKED: HookReply = { status: 200, body: { data: { revoked: true } } };
const kindOf = (e: unknown): string => {
  const x = e as { code?: unknown; name?: unknown } | null;
  return typeof x?.code === "string" ? x.code : typeof x?.name === "string" ? x.name : "Error";
};

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === "string" ? v : v === null || v === undefined ? "" : String(v));
/** 時刻 → ISO の字（読めない・無いは null） */
function iso(v: unknown): string | null {
  if (v === null || v === undefined || v === "") return null;
  const d = v instanceof Date ? v : new Date(str(v));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}
/** 入れ子（client・workspace・member）か、平らな列（client_name・workspace_id など）のどちらでも読む */
function part(r: Obj, key: string): Obj {
  if (isObj(r[key])) return r[key] as Obj;
  const out: Obj = {};
  for (const [k, v] of Object.entries(r)) if (k.startsWith(`${key}_`)) out[k.slice(key.length + 1)] = v;
  return out;
}

/** DB の 1 行 → 口の 1 つのつなぎ（鍵をそろえる。withMember は管理者の一覧） */
function toConn(raw: unknown, withMember: boolean): Conn {
  // 1 列の setof jsonb は { <関数名>: {...} } で来るので中を読む
  const outer = isObj(raw) ? raw : {};
  const vals = Object.values(outer);
  const r = vals.length === 1 && isObj(vals[0]) && "id" in (vals[0] as Obj) ? (vals[0] as Obj) : outer;
  const c = part(r, "client");
  const w = part(r, "workspace");
  const conn: Conn = {
    id: str(r["id"]),
    client: { name: str(c["name"]), host: str(c["host"]), kind: str(c["kind"]) },
    workspace: { id: str(w["id"]), name: str(w["name"]) },
    created_at: iso(r["created_at"]) ?? "",
    last_used_at: iso(r["last_used_at"]),
    working: r["working"] === true,
    confirm_mode: r["confirm_mode"] === "all" ? "all" : "ask",
  };
  if (!withMember) return conn;
  const m = part(r, "member");
  return { ...conn, member: { id: str(m["id"]), name: str(m["name"]), mine: m["mine"] === true } };
}

/** 本人の一覧：同じログインの全部の会社の生きているつなぎ（並びは DB の関数のまま） */
export function createListMyAiConnections(d: AiConnectionsDeps) {
  return async (a: HookArgs): Promise<HookReply> => {
    try {
      const rows = await withTenant(d.appPool, a.ctx, async (cl) => {
        const r = await cl.query<Obj>("select * from app.ai_connections_mine()");
        return r.rows;
      });
      return { status: 200, body: { data: { connections: rows.map((x) => toConn(x, false)) } } };
    } catch (e) {
      console.error(`[ai-connections] 自分のつなぎを読めなかった（${kindOf(e)}）`);
      return unavailable();
    }
  };
}

/** 取り消しの文（関数の名前は字で決める・道の id だけを $1 で渡す＝G10） */
const REVOKE_SQL = {
  mine: "select app.ai_connection_revoke_mine($1::uuid) as v",
  admin: "select app.ai_connection_revoke_admin($1::uuid) as v",
} as const;

/** 取り消しの関数を 1 回呼ぶ（偽＝取り消せる生きているつなぎでない → 404） */
async function revokeBy(
  d: AiConnectionsDeps,
  a: HookArgs,
  who: keyof typeof REVOKE_SQL,
  what: string,
): Promise<HookReply> {
  if (!a.id) return NOT_FOUND;
  const id = a.id;
  try {
    const ok = await withTenant(d.appPool, a.ctx, async (cl) => {
      const r = await cl.query<{ v: boolean | null }>(REVOKE_SQL[who], [id]);
      return r.rows[0]?.v === true;
    });
    return ok ? REVOKED : NOT_FOUND;
  } catch (e) {
    const k = kindOf(e);
    if (k === "42501") return FORBIDDEN;
    console.error(`[ai-connections] ${what}を取り消せなかった（${k}）`);
    return unavailable();
  }
}

/** 本人の取り消し（self_revoked・安全の記録 1 行） */
export function createRevokeMyAiConnection(d: AiConnectionsDeps) {
  return (a: HookArgs): Promise<HookReply> => revokeBy(d, a, "mine", "自分のつなぎ");
}

/** 管理者の一覧：今の会社の全員の生きているつなぎ（500 件で切り、超えたら capped） */
export function createListAiConnections(d: AiConnectionsDeps) {
  return async (a: HookArgs): Promise<HookReply> => {
    try {
      const v = await withTenant(d.appPool, a.ctx, async (cl) => {
        const r = await cl.query<{ v: unknown }>("select app.ai_connections_workspace() as v");
        return r.rows[0]?.v;
      });
      const o = isObj(v) ? v : {};
      const list = Array.isArray(o["connections"]) ? (o["connections"] as unknown[]) : [];
      return {
        status: 200,
        body: { data: { connections: list.map((x) => toConn(x, true)), capped: o["capped"] === true } },
      };
    } catch (e) {
      const k = kindOf(e);
      if (k === "42501") return FORBIDDEN;
      console.error(`[ai-connections] 会社のつなぎを読めなかった（${k}）`);
      return unavailable();
    }
  };
}

/** 管理者の取り消し（ほかの人の分は admin_revoked・鈴・記録。自分の分は self_revoked・記録） */
export function createRevokeAiConnection(d: AiConnectionsDeps) {
  return (a: HookArgs): Promise<HookReply> => revokeBy(d, a, "admin", "会社のつなぎ");
}
