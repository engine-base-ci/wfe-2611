// K-62「AI に任せる」の PC が呼ぶ口の試験の共通の土台（delegate-bridge.test.ts・delegate-bridge-more.test.ts が読む）。分ける前の delegate-bridge.test.ts の頭（土台の立て方・道具）をそのまま移した。
//   行（it）の中身は delegate-bridge.test.ts と delegate-bridge-more.test.ts にある。土台は各ファイルの頭で setupDelegateBridge() を 1 回呼んで立てる（ファイルごとに本物の DB を立てる）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。
import { afterAll, beforeAll, expect } from "vitest";
import type { Person } from "../fixture.js";
import { delegateOk, makeKit, type Device, type Kit } from "./delegate-kit.js";

export let k: Kit;
export let other: Person; // 同じ会社の別の人（担当を替える先）
/** Claude Code のセッションの id（本物は uuid。契約も uuid・D-129.42） */
export const SESS = {
  k62: "62626262-0000-4000-8000-00000000a001",
  ticket1: "62626262-0000-4000-8000-00000000a002",
  k6263: "62626262-0000-4000-8000-00000000a003",
  k6263b: "62626262-0000-4000-8000-00000000a004",
  a1: "62626262-0000-4000-8000-00000000a005",
  a2: "62626262-0000-4000-8000-00000000a006",
} as const;

/** 試験の土台を立てる（各ファイルの頭で 1 回呼ぶ）。中身は分ける前の delegate-bridge.test.ts の beforeAll・afterAll のまま */
export function setupDelegateBridge(): void {
  beforeAll(async () => {
    k = await makeKit();
    other = await k.f.person(k.T.tenantId, k.T.rootScope, { name: "山田", ticketAbility: "edit" });
  }, 90_000);
  afterAll(async () => {
    await k?.close();
  });
}

export const fresh = async (name: string): Promise<{ p: Person; pc: Device }> => {
  const p = await k.f.person(k.T.tenantId, k.T.rootScope, { name, ticketAbility: "edit" });
  return { p, pc: await k.device(p) };
};
/** 任せて、その PC で取るところまで */
export const started = async (p: Person, pc: Device, purpose?: string) => {
  const t = await k.ticket(p, purpose ? { purpose } : {});
  const d = await delegateOk(k, p, t);
  const job = await k.takeJob(pc);
  expect(job.job_id).toBe(d.job_id);
  return { t, d, job };
};
export const runRow = async (runId: string) => (await k.q("select * from action_runs where id = $1", [runId]))[0]!;
export const artifactVersions = (t: string) =>
  k.q<{ version: number; body: { text?: string }; edited_by: string; edited_by_clone: boolean }>(
    `select v.version, v.body, v.edited_by, v.edited_by_clone from ticket_section_versions v
       join ticket_sections s on s.id = v.section_id where s.ticket_id = $1 and s.section_key = 'artifacts' order by v.version`,
    [t],
  );
export const approvalsOf = (t: string) =>
  k.q<{
    kind: string;
    status_id: string;
    approver_member_id: string;
    action_run_id: string;
    decision: string | null;
    irreversible: boolean;
  }>(
    // 承認待ちの行の形は K-63 が前提にする（status_id pending・irreversible は骨格では true・D-128.177）
    "select kind, status_id, approver_member_id, action_run_id, decision, irreversible from approvals where ticket_id = $1",
    [t],
  );

/** その人の待っている仕事の数（ほかの PC が取っても変わらないことを見る） */
export const queuedFor = (memberId: string) =>
  k.n("select count(*) as n from bridge_jobs where member_id = $1 and state_id = 'queued'", [memberId]);
export const systemLines = async (t: string) =>
  (
    await k.q<{ body: string }>(
      "select body from ticket_messages where ticket_id = $1 and kind = 'system' order by created_at",
      [t],
    )
  ).map((x) => x.body);
