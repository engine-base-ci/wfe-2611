// K-1532「Claude 自身がチケットの仕事をする口（MCP の道具 M7 が中で呼ぶ）」の試験の土台（claude-run.test.ts・claude-run-finish.test.ts が使う）。
//   土台は段 1 の K-62 の試験の道具 F5/delegate-kit.ts（本物の Postgres・本物の口の入口）。
//   K-1532 の口の振る舞い（apps/api/src/hooks/claude-run.ts）と止める口（K-731 の apps/api/src/hooks/run-stop.ts）は、
//   F3/leaf-hooks.ts で最初の要求のときに 1 回だけ読む（準備で読まない＝実装の前の切る段の smoke で準備ごと落とさない・answer=8f745003d023）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。時刻は眠らずに DB の行の時刻を動かす。
import type { Person } from "../fixture.js";
import { quietWrite } from "../fixture.js";
import { json, makeKit, type Kit } from "./delegate-kit.js";
import { leafHooks } from "../F3/leaf-hooks.js";

export interface RunKit {
  k: Kit;
  /** 会社に入った人（書ける edit・見るだけ view・権限なし null）。admin を付けるとワークスペースの管理者（tenant_memberships.role = admin）。
   *  scope "other" は根の下の別のグループに置く（チケットは根のグループに作るので、権限なしなら見えない人。根に置くと visible_scopes で見えてしまう） */
  person: (
    name: string,
    o?: { ability?: "edit" | "view" | null; admin?: boolean; scope?: "root" | "other" },
  ) => Promise<Person>;
  /** 実施事項（todo の区画の本文）を置いたチケット。既定は 3 項目（1 つは済み）・確認項目は kit の 1 件＋1 件で 2 件 */
  ticket: (creator: Person, o?: { assignee?: Person; todo?: string | null; specs?: number }) => Promise<string>;
  get: (p: Person, ticketId: string) => Promise<Response>;
  start: (p: Person, ticketId: string, body?: unknown) => Promise<Response>;
  progress: (p: Person, runId: string, body: unknown) => Promise<Response>;
  finish: (p: Person, runId: string, body: unknown) => Promise<Response>;
  stop: (p: Person, runId: string) => Promise<Response>;
  /** 始めて 201 を確かめ、実行の id を返す */
  started: (p: Person, ticketId: string) => Promise<string>;
  runRow: (runId: string) => Promise<Record<string, unknown>>;
  claudeRuns: (ticketId: string) => Promise<number>;
  lines: (ticketId: string, word: string) => Promise<number>;
  audits: (action: string, runId: string) => Promise<number>;
  /** 最後の記録を n 分 n 秒前に置く（眠らずに時刻を進める） */
  ago: (runId: string, seconds: number) => Promise<void>;
  setStage: (ticketId: string, key: string) => Promise<void>;
  specIds: (ticketId: string) => Promise<string[]>;
  close: () => Promise<void>;
}

export const TODO3 = "- 問い合わせのメールと添付を読む\n- [x] 宛名を確かめる\n- 返信の下書きを書く";
export const VIEW_KEYS = ["busy", "can", "checks", "run", "ticket", "todo"];
export const RUN_KEYS = [
  "asking",
  "by",
  "events",
  "events_total",
  "finished_at",
  "id",
  "last_report_at",
  "result",
  "started_at",
  "status",
  "step",
  "stopped_reason",
];
/** 10 分の決まりで止まった訳（下絵 v105-claude-cards/cards/run.tsx の run-failed の注記の 1 文目と同じ字） */
export const TIMEOUT_WHY = "10 分 Kaname に記録が届いていないので、止まったとみなしました";

export type View = {
  ticket: { id: string; number: string; title: string; stage: string; assignee: { id: string; name: string } | null };
  todo: { total: number; open: number; items: { index: number; text: string; done: boolean }[] };
  checks: { total: number; items: { id: string; title: string }[] };
  run: null | {
    id: string;
    status: string;
    step: number;
    by: { id: string; name: string };
    started_at: string;
    last_report_at: string | null;
    finished_at: string | null;
    stopped_reason: string | null;
    asking: string | null;
    events_total: number;
    events: { at: string; kind: string; text: string }[];
    result: null | { checks_ok: number; checks_total: number };
  };
  busy: null | { run_id: string; agent: string; by: { id: string; name: string } };
  can: { start: boolean; why: string | null; stop: boolean };
};
export const view = async (r: Response): Promise<View> => (await json(r)).data as View;

export async function makeRunKit(): Promise<RunKit> {
  const k = await makeKit();
  leafHooks(k.f, ["claude-run", "run-stop"]);
  for (const op of [
    "getTicketClaudeRun",
    "startTicketClaudeRun",
    "reportClaudeRunProgress",
    "finishClaudeRun",
    "stopActionRun",
    "getActionRun",
    "listTicketRuns",
    "getTicket",
    "delegateTicket",
  ])
    k.f.limits[op] = 100_000;
  let other: Promise<string> | null = null;
  /** 根の下の別のグループ（1 回だけ作る・F4/ticket-estimate.test.ts と同じ置き方） */
  const otherScope = (): Promise<string> =>
    (other ??= k.f.admin
      .query<{ id: string }>(
        "insert into scopes (tenant_id, name, ticket_prefix, parent_id) values ($1, '別のグループ', 'CR', $2) returning id",
        [k.T.tenantId, k.T.rootScope],
      )
      .then((r) => r.rows[0]!.id));
  const person: RunKit["person"] = async (name, o = {}) => {
    const ability = o.ability === undefined ? "edit" : o.ability;
    const scope = o.scope === "other" ? await otherScope() : k.T.rootScope;
    const p = await k.f.person(k.T.tenantId, scope, { name, ticketAbility: ability });
    if (o.admin)
      await quietWrite(k.f, "update tenant_memberships set role = 'admin' where member_id = $1 and tenant_id = $2", [
        p.id,
        k.T.tenantId,
      ]);
    return p;
  };
  const ticket: RunKit["ticket"] = async (creator, o = {}) => {
    const t = await k.ticket(creator, o.assignee ? { assignee: o.assignee } : {});
    const todo = o.todo === undefined ? TODO3 : o.todo;
    await quietWrite(k.f, "delete from ticket_sections where ticket_id = $1 and section_key = 'todo'", [t]);
    if (todo !== null)
      await quietWrite(
        k.f,
        `insert into ticket_sections (tenant_id, ticket_id, section_key, position, body, version, created_by, updated_by)
         select tenant_id, id, 'todo', 50, jsonb_build_object('text', $2::text), 1, $3, $3 from tickets where id = $1`,
        [t, todo, creator.id],
      );
    for (let i = 1; i < (o.specs ?? 2); i += 1)
      await quietWrite(
        k.f,
        "insert into test_specs (tenant_id, ticket_id, check_kind, title, created_by) select tenant_id, id, 'ai', $2, $3 from tickets where id = $1",
        [t, `敬語と宛名が正しい ${i}`, creator.id],
      );
    return t;
  };
  const req = (p: Person, method: string, path: string, body?: unknown) =>
    k.f.req(method, path, body === undefined ? { headers: p.auth } : { body, headers: p.auth });
  const started: RunKit["started"] = async (p, t) => {
    const r = await req(p, "POST", `/tickets/${t}/claude-run`, {});
    if (r.status !== 201) throw new Error(`始められない ${r.status} ${await r.text()}`);
    return (await view(r)).run!.id;
  };
  return {
    k,
    person,
    ticket,
    get: (p, t) => req(p, "GET", `/tickets/${t}/claude-run`),
    start: (p, t, body = {}) => req(p, "POST", `/tickets/${t}/claude-run`, body),
    progress: (p, id, body) => req(p, "POST", `/action_runs/${id}/progress`, body),
    finish: (p, id, body) => req(p, "POST", `/action_runs/${id}/result`, body),
    stop: (p, id) => req(p, "POST", `/action_runs/${id}/stop`, {}),
    started,
    runRow: async (id) => (await k.q("select * from action_runs where id = $1", [id]))[0]!,
    claudeRuns: (t) => k.n("select count(*) as n from action_runs where ticket_id = $1 and agent = 'claude'", [t]),
    lines: async (t, word) =>
      (
        await k.q<{ body: string }>("select body from ticket_messages where ticket_id = $1 and kind = 'system'", [t])
      ).filter((x) => x.body.includes(word)).length,
    audits: (action, id) =>
      k.n("select count(*) as n from audit_events where action = $1 and target_id = $2", [action, id]),
    ago: (id, s) =>
      quietWrite(k.f, "update action_runs set last_report_at = now() - make_interval(secs => $2) where id = $1", [
        id,
        s,
      ]),
    setStage: (t, key) =>
      quietWrite(
        k.f,
        "update tickets set stage_id = (select s.id from ticket_stages s where s.tenant_id = tickets.tenant_id and s.key = $2) where id = $1",
        [t, key],
      ),
    specIds: async (t) =>
      (
        await k.q<{ id: string }>(
          "select id from test_specs where ticket_id = $1 and deleted_at is null order by created_at, id",
          [t],
        )
      ).map((x) => x.id),
    close: () => k.close(),
  };
}
