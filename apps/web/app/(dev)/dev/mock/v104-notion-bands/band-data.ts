// v1.0.4 の下絵「Notion の作法の詳細の帯」（K-1485）の状態ごとの答え。本番の帯の部品（F5 の ApproveBand・DelegateBand）に渡す値と、
//   帯が読む口（getTicket・getApproval・getActionRun・me）の答えを、状態ごとに 1 か所で持つ。答えの形は前の段の試験の道具
//   （tests/features/F5/approve-complete.harness.ts の ticketOf・runView・detailOf）と同じ。時計は読まない（下絵の今日は固定）
import type { RunView } from "@/features/F5/delegate/use-run";

export const TICKET_ID = "0193c5a0-0000-7000-8000-00000000b104";
export const ME_ID = "11111111-0000-4000-8000-000000000001";
const APPROVAL_ID = "0193c5a0-0000-7000-8000-0000000ab104";
const RUN_ID = "0193c5a0-0000-7000-8000-0000000eb104";
const AT = "2026-12-02T01:00:00Z";

export type BandStateKey = "approval" | "running" | "failed" | "before" | "confirm-done" | "done" | "delegated";

interface StateDef {
  stage: { key: string; name: string };
  run: RunView | null;
  approval: Record<string, unknown> | null;
  canComplete: boolean;
  canDelegate: boolean;
  completed: { at: string; by: string } | null;
  /** 本文のチェックの箱が全部済みか（完了の案内の状態） */
  allChecked: boolean;
}

const run = (status: string, phase: RunView["phase"], o: Partial<RunView> = {}): RunView => ({
  id: RUN_ID,
  ticket_id: TICKET_ID,
  phase,
  status,
  by: { member_id: ME_ID, display_name: "山田" },
  pc: "live",
  silent: false,
  last_event_at: AT,
  progress: null,
  stopped_reason: null,
  return_reason: null,
  started_at: AT,
  finished_at: null,
  checks: { state: "none" },
  ...o,
});

export const STATES: Record<BandStateKey, StateDef> = {
  approval: {
    stage: { key: "awaiting_approval", name: "承認待ち" },
    run: run("done", "make", { finished_at: AT }),
    approval: { id: APPROVAL_ID, can_decide: true, irreversible: true, note: null, approver_name: "高本" },
    canComplete: false,
    canDelegate: false,
    completed: null,
    allChecked: false,
  },
  running: {
    stage: { key: "running", name: "実行中" },
    run: run("running", "make"),
    approval: null,
    canComplete: false,
    canDelegate: false,
    completed: null,
    allChecked: false,
  },
  failed: {
    stage: { key: "doing", name: "作業中" },
    run: run("stopped", "make", { stopped_reason: "金額が見積の月額と合いませんでした", finished_at: AT }),
    approval: null,
    canComplete: false,
    canDelegate: true,
    completed: null,
    allChecked: false,
  },
  before: {
    stage: { key: "doing", name: "作業中" },
    run: null,
    approval: null,
    canComplete: false,
    canDelegate: true,
    completed: null,
    allChecked: false,
  },
  "confirm-done": {
    stage: { key: "doing", name: "作業中" },
    run: null,
    approval: null,
    canComplete: true,
    canDelegate: false,
    completed: null,
    allChecked: true,
  },
  done: {
    stage: { key: "done", name: "完了" },
    run: null,
    approval: null,
    canComplete: false,
    canDelegate: false,
    completed: { at: "2026-11-02T01:48:00Z", by: "高本" },
    allChecked: true,
  },
  delegated: {
    stage: { key: "running", name: "実行中" },
    run: run("queued", "make"),
    approval: null,
    canComplete: false,
    canDelegate: false,
    completed: null,
    allChecked: false,
  },
};

const bodyOf = (checked: boolean) => ({
  doc: {
    type: "doc",
    content: [
      { type: "paragraph", content: [{ type: "text", text: "月末の請求を出す" }] },
      {
        type: "taskList",
        content: ["請求書を作る", "先方に送る"].map((text) => ({
          type: "taskItem",
          attrs: { checked },
          content: [{ type: "paragraph", content: [{ type: "text", text }] }],
        })),
      },
    ],
  },
  text: "月末の請求を出す",
});

/** getTicket の答え（帯が読むところ） */
export function detailOf(key: BandStateKey) {
  const s = STATES[key];
  return {
    ticket: { id: TICKET_ID, number: "EG-128", title: "セイコー商事の 11 月分の請求書を送る" },
    stage: s.stage,
    assignee: { id: ME_ID, display_name: "高本" },
    body: bodyOf(s.allChecked),
    approval: s.approval,
    can: { complete: s.canComplete, delegate: s.canDelegate },
    completed: s.completed,
    no_spec_reason: null,
  };
}

/** getApproval の答え（承認待ちの帯の中身） */
export const approvalDetail = () => ({
  approval: {
    id: APPROVAL_ID,
    kind: "artifact",
    status_id: "pending",
    decision: null,
    decided_at: null,
    irreversible: true,
    note: null,
    approver_member_id: ME_ID,
    approver_name: "高本",
    created_at: AT,
  },
  ticket: {
    id: TICKET_ID,
    number: "EG-128",
    title: "セイコー商事の 11 月分の請求書を送る",
    stage_key: "awaiting_approval",
  },
  artifact_version: { version: 1, text: "株式会社サンプル 御中\n11 月分の請求書をお送りします。" },
  checks: [],
  check_summary: null,
  cautions: ["取り消せません"],
  irreversible: true,
  can_decide: true,
  chain: [],
});

export const meAnswer = {
  member_id: ME_ID,
  tenant_id: "aaaaaaaa-0000-4000-8000-000000000001",
  display_name: "高本",
  role_id: "owner",
  scope_id: null,
};
