// MCP の道具の葉（M1〜M14b）の試験の土台（K-1538 が切る段で書き、carry で運ぶ）。道具の中身の試験が使う。
//   K-1516 の土台の形だけを使う：route.ts の registerMcp・withMcpCall／gate.ts の buildRegistry・implementedBy・recordAudit／types.ts の McpTool。
//   人・会社・メール・DB の手助けは K-800 の admin.harness.ts（setupAdmin）をそのまま使い、その上に MCP の口を付けたアプリを 1 つ作る。
//   本物：Postgres・口の入口（createApp と op.ts）・口の振る舞い（hooks の register）・中の呼び出し（app.request）・記録 mcp.tool_call。
//   偽：OAuth の鍵の確かめ（K-1514 の McpTokenVerifier の形・人ごとの鍵）・プランの可否（K-1517 の McpPlanCheck の形・会社ごとに閉じたまとまり）。
//   src は試験の本体の h.ready() で動的 import で読む（実装の前の smoke で、まだ無いファイルを準備で読んで準備ごと落とさない・answer=8f745003d023）。
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRepository } from "@kaname/db/repository";
import type { TenantContext } from "@kaname/db/context";
import { createApp } from "../../src/app.js";
import type { Hook } from "../../src/contract/deps.js";
import type { HookDeps, HookModule } from "../../src/hooks/registry.js";
import { nextIp, type Person } from "../features/fixture.js";
import { setupAdmin, type AdminHarness, type SentMail } from "../features/F10/admin.harness.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = join(HERE, "..", "..", "src");
export const WEB = "https://app.kaname.test";
const PRM = "https://api.kaname.test/.well-known/oauth-protected-resource/mcp";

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
export interface McpToolsHarness extends AdminHarness {
  /** Claude から tools/call（その人の鍵で） */
  tool: (p: Person, name: string, args?: J) => Promise<ToolReply>;
  /** tools/list の道具（その人の鍵で） */
  tools: (p: Person) => Promise<J[]>;
  /** その会社のプランで、まとまり（TOGGLE_GROUPS の鍵・例 settings_write）を閉じる／開け直す */
  closeGroup: (tenantId: string, group: string) => void;
  openGroup: (tenantId: string, group: string) => void;
  /** 同じアプリの口を画面のログインで直に叩く（道は /api/v1 から・道具の答えと口の答えを比べる） */
  api: (p: Person, method: string, path: string, body?: unknown) => Promise<{ status: number; body: J }>;
  /** その会社の記録 mcp.tool_call のうち、道具の名前（target_id）の行（payload つき） */
  mcpAudits: (tenantId: string, tool: string) => Promise<J[]>;
}

/** toolFiles：apps/api/src/mcp/tools/ の下の名前（拡張子なし）。hooks：apps/api/src/hooks/ の下の名前（拡張子なし） */
export function setupMcpTools(o: { toolFiles: readonly string[]; hooks: readonly string[] }): McpToolsHarness {
  const a = setupAdmin();
  const h = a as McpToolsHarness;
  const closed = new Set<string>();
  const hooks: Record<string, Hook> = {};
  let app: ReturnType<typeof createApp> | null = null;
  let loading: Promise<void> | null = null;
  let seq = 0;
  const baseReady = a.ready;

  const load = async (): Promise<void> => {
    await baseReady();
    const repo = await createRepository(a.f.pool);
    const d = {
      appPool: a.f.pool,
      repo,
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
    const route = (await import(join(SRC, "mcp", "route.ts"))) as Record<string, (...x: unknown[]) => unknown>;
    const gate = (await import(join(SRC, "mcp", "gate.ts"))) as Record<string, (...x: unknown[]) => unknown>;
    const modules: unknown[] = [];
    for (const file of o.toolFiles)
      modules.push(((await import(join(SRC, "mcp", "tools", `${file}.ts`))) as { tools: unknown }).tools);
    // 画面のログインの偽（admin.harness.ts と同じ頭）。MCP の中の呼び出しは withMcpCall が鍵の人を返す
    const web = async (hd: Headers) => {
      const m = /^Bearer fake:member:([0-9a-f-]{36}):([0-9a-f-]{36})$/.exec(hd.get("authorization") ?? "");
      if (!m) return null;
      const ctx: TenantContext = { tenantId: m[1]!, userId: m[2]!, role: "member", stepUpAt: null };
      return { ctx, termsPending: false, sessionId: "", authUserId: "" };
    };
    const built = createApp({
      version: "test",
      repo,
      resolve: route["withMcpCall"]!(web) as never,
      contract: { hooks, limits: a.limits },
    });
    // K-1516 の港 McpTokenVerifier＝(headers) → McpPrincipal | null。試験の鍵は「mcp-test-<会社>-<人>」
    const verifyToken = async (hd: Headers) => {
      const m = /^Bearer mcp-test-([0-9a-f-]{36})-([0-9a-f-]{36})$/.exec(hd.get("authorization") ?? "");
      if (!m) return null;
      const ctx: TenantContext = { tenantId: m[1]!, userId: m[2]!, role: "member", stepUpAt: null };
      return {
        resolved: { ctx, sessionId: "", authUserId: "", termsPending: false, mfaPending: false },
        clientId: "https://claude.ai/oauth/claude-code-client-metadata",
        clientName: "Claude",
      };
    };
    route["registerMcp"]!(built, {
      tools: gate["buildRegistry"]!(modules),
      implemented: gate["implementedBy"]!(hooks, repo),
      planAllows: async (p: { resolved: { ctx: TenantContext } }, group: string) =>
        !closed.has(`${p.resolved.ctx.tenantId}:${group}`),
      audit: gate["recordAudit"]!(a.f.pool),
      verifyToken,
      loadCard: async () => "<!doctype html><p>カード</p>",
      webBaseUrl: WEB,
      resourceMetadataUrl: PRM,
      allowedOrigins: ["https://claude.ai", WEB],
      version: "test",
    });
    app = built;
  };

  h.ready = async () => {
    loading ??= load();
    await loading;
  };
  const rpc = async (p: Person, method: string, params: J): Promise<J> => {
    await h.ready();
    const r = await Promise.resolve(
      app!.request("http://localhost/mcp", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          "x-forwarded-for": nextIp(),
          authorization: `Bearer mcp-test-${p.tenantId}-${p.id}`,
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: ++seq, method, params }),
      }),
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
    await h.ready();
    const r = await Promise.resolve(
      app!.request(`http://localhost/api/v1${path}`, {
        method,
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": nextIp(),
          authorization: `Bearer fake:member:${p.tenantId}:${p.id}`,
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
    );
    const text = await r.text();
    return { status: r.status, body: (text ? JSON.parse(text) : {}) as J };
  };
  h.tools = async (p) => (((await rpc(p, "tools/list", {}))["result"] as J)["tools"] ?? []) as J[];
  h.closeGroup = (tenantId, group) => {
    closed.add(`${tenantId}:${group}`);
  };
  h.openGroup = (tenantId, group) => {
    closed.delete(`${tenantId}:${group}`);
  };
  h.mcpAudits = (tenantId, tool) =>
    a.rows(
      "select actor_member_id, payload from audit_events where tenant_id = $1 and action = 'mcp.tool_call' and target_id = $2 order by occurred_at",
      [tenantId, tool],
    );
  return h;
}
