// K-1538 の試験の手助け（会社の組み立ての道具 org.ts）。MCP の口は K-1516 の土台 mcp.harness.ts の mcpWorld 1 つ（PM の決め P1）。
//   この手助けは自分で口を組まない：会社ごとに mcpWorld を 1 つ作り、道具のファイルと本物の hooks・上限の表を差すだけ。
//   人・会社・メール・DB の手助けは K-800 の admin.harness.ts（setupAdmin）をそのまま使う。
//   mcpWorld に足す物（hooks・addPeople）は .ticket-flow/out/v1.0.5/fix/harness-needs.md（K-1516 が足す）。
//   src は試験の本体の h.ready() で動的 import で読む（実装の前の smoke で、まだ無いファイルを準備で読んで準備ごと落とさない・answer=8f745003d023）。
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRepository } from "@kaname/db/repository";
import type { Hook } from "../../src/contract/deps.js";
import type { HookDeps, HookModule } from "../../src/hooks/registry.js";
import { nextIp, type Person } from "../features/fixture.js";
import { setupAdmin, type AdminHarness, type SentMail } from "../features/F10/admin.harness.js";
import { mcpWorld, tokenOf, WEB, type World as Mcp } from "./mcp.harness.js";

export { WEB };
const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "src");

type J = Record<string, unknown>;
/** 道具の答え（tools/call の result を読みやすく） */
export interface ToolReply {
  isError: boolean;
  /** structuredContent（無ければ {}） */
  data: J;
  /** content の text をつないだ字 */
  text: string;
  /** _meta（無ければ {}） */
  meta: J;
}
export interface OrgToolsKit extends AdminHarness {
  /** Claude から tools/call（その人の鍵で） */
  tool: (p: Person, name: string, args?: J) => Promise<ToolReply>;
  /** tools/list の道具（その人の鍵で） */
  tools: (p: Person) => Promise<J[]>;
  /** その会社のプランで、まとまり（TOGGLE_GROUPS の鍵・例 settings_write）を閉じる／開け直す（その会社の mcpWorld の plan.closed） */
  closeGroup: (tenantId: string, group: string) => void;
  openGroup: (tenantId: string, group: string) => void;
  /** 同じアプリの口を画面のログインで直に叩く（道は /api/v1 から・道具の答えと口の答えを比べる） */
  api: (p: Person, method: string, path: string, body?: unknown) => Promise<{ status: number; body: J }>;
  /** その会社の記録 mcp.tool_call のうち、道具の名前（target_id）の行（payload つき） */
  mcpAudits: (tenantId: string, tool: string) => Promise<J[]>;
  /** その人の鍵の確かめのしかた（K-1601・つなぎの confirm_mode）を替える。既定は ask */
  confirmMode: (p: Person, mode: "ask" | "all") => Promise<void>;
}

/** toolFiles：apps/api/src/mcp/tools/ の下の名前（拡張子なし）。hooks：apps/api/src/hooks/ の下の名前（拡張子なし） */
export function setupOrgTools(o: { toolFiles: readonly string[]; hooks: readonly string[] }): OrgToolsKit {
  const a = setupAdmin();
  const h = a as OrgToolsKit;
  const hooks: Record<string, Hook> = {};
  const tools: unknown[] = [];
  const worlds = new Map<string, Mcp>();
  const closed = new Map<string, Set<string>>();
  let loading: Promise<void> | null = null;
  let seq = 0;
  const baseReady = a.ready;

  const load = async (): Promise<void> => {
    await baseReady();
    const d = {
      appPool: a.f.pool,
      repo: await createRepository(a.f.pool),
      mailer: async (m: SentMail) => {
        if (a.failMailTo.has(m.to)) throw new Error("送れなかった（試験）");
        a.mails.push(m);
      },
      objects: { signUrl: async () => null },
      config: { env: "test", webBaseUrl: WEB, opsEmail: "ops@example.com" },
    } as unknown as HookDeps;
    for (const name of o.hooks) {
      const m = (await import(join(SRC, "hooks", `${name}.ts`))) as { register: HookModule };
      Object.assign(hooks, m.register.make(d));
    }
    for (const file of o.toolFiles)
      tools.push(...((await import(join(SRC, "mcp", "tools", `${file}.ts`))) as { tools: unknown[] }).tools);
  };
  h.ready = async () => {
    loading ??= load();
    await loading;
  };
  /** K-1103：招く口は席の上限（無料は 3 人まで）で止まる。土台の会社は社内 6 人なので、人数の上限を持たない
   *  試験だけのプラン（limits に members が無い＝上限なし）の契約を会社ごとに 1 回だけ置く（invite-create.test.ts と同じ・プランの行はこの会社の中）。
   *  同じ会社へ同時に呼ぶ試験（K1538-API-033）があるので、置く途中の約束を会社ごとに持って 2 回入れない */
  const planned = new Map<string, Promise<void>>();
  const unlimited = (tenantId: string): Promise<void> => {
    let p = planned.get(tenantId);
    if (!p) {
      p = (async () => {
        const plan = await a.f.admin.query<{ id: string }>(
          "insert into plans (tenant_id, key, name, price_monthly, limits) values ($1, 'k1538-unlimited', 'K1538 の試験（上限なし）', 0, '{}'::jsonb) returning id",
          [tenantId],
        );
        await a.f.admin.query(
          "insert into subscriptions (tenant_id, plan_id, status_id, started_at) values ($1, $2, 'active', now() - interval '40 days')",
          [tenantId, plan.rows[0]!.id],
        );
      })();
      planned.set(tenantId, p);
    }
    return p;
  };
  /** その人の会社の mcpWorld（無ければ作る）。人は後から足す（addPeople）・閉じたまとまりはその会社の分に合わせる */
  const worldOf = async (p: Person): Promise<Mcp> => {
    await h.ready();
    let x = worlds.get(p.tenantId);
    if (!x) {
      await unlimited(p.tenantId);
      x = await mcpWorld(a.f, p.tenantId, [p], { tools: () => tools, hooks, limits: a.limits });
      worlds.set(p.tenantId, x);
    }
    x.addPeople([p]);
    x.plan.closed.clear();
    for (const g of closed.get(p.tenantId) ?? []) x.plan.closed.add(g);
    return x;
  };
  const rpc = async (p: Person, method: string, params: J): Promise<J> => {
    const x = await worldOf(p);
    const r = await x.post(
      { jsonrpc: "2.0", id: ++seq, method, params },
      { authorization: `Bearer ${tokenOf(p)}`, "x-forwarded-for": nextIp() },
    );
    if (r.status !== 200) throw new Error(`/mcp が ${r.status}：${await r.text()}`);
    return (await r.json()) as J;
  };
  h.tool = async (p, name, args = {}) => {
    const j = await rpc(p, "tools/call", { name, arguments: args });
    if (j["error"]) throw new Error(`tools/call ${name} が JSON-RPC の誤り：${JSON.stringify(j["error"])}`);
    const res = (j["result"] ?? {}) as J;
    const content = (res["content"] ?? []) as { text?: string }[];
    return {
      isError: res["isError"] === true,
      data: (res["structuredContent"] ?? {}) as J,
      text: content.map((c) => c.text ?? "").join("\n"),
      meta: (res["_meta"] ?? {}) as J,
    };
  };
  h.api = async (p, method, path, body) => {
    const x = await worldOf(p);
    const r = await x.raw({
      path: `/api/v1${path}`,
      method,
      headers: {
        "content-type": "application/json",
        "x-forwarded-for": nextIp(),
        authorization: `Bearer fake:member:${p.tenantId}:${p.id}`,
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const text = await r.text();
    return { status: r.status, body: (text ? JSON.parse(text) : {}) as J };
  };
  h.tools = async (p) => (((await rpc(p, "tools/list", {}))["result"] as J)["tools"] ?? []) as J[];
  h.closeGroup = (tenantId, group) => {
    closed.set(tenantId, new Set([...(closed.get(tenantId) ?? []), group]));
  };
  h.openGroup = (tenantId, group) => {
    closed.set(tenantId, new Set([...(closed.get(tenantId) ?? [])].filter((g) => g !== group)));
  };
  h.mcpAudits = (tenantId, tool) =>
    a.rows(
      "select actor_member_id, payload from audit_events where tenant_id = $1 and action = 'mcp.tool_call' and target_id = $2 order by occurred_at",
      [tenantId, tool],
    );
  h.confirmMode = async (p, mode) => {
    (await worldOf(p)).setConfirmMode(p, mode);
  };
  return h;
}
