// まだ無い画面 36 個の下絵（K-2000）。1 つの id ＝ 1 つの画面（状態は features/V2/<画面>/mock.tsx の states・索引 /dev/mock/v2 から開く）。
//   本番と同じ部品（components/k・features/V2/<画面>/views.tsx）に仮の値を渡すだけ（口は呼ばない）。本人の OK が出た画面から、同じ views を本物の道につなぐ。
//   状態の並びは機械が読む（scripts/ci/canvas_field_gate.py）：{ id, screen, label, ticket } の順と引用符を崩さない。

export interface MockEntry {
  id: string;
  /** 画面の id（05_flow/flow.json の screens） */
  screen: string;
  label: string;
  /** この画面を作る葉 */
  ticket: string;
  /** 本物の道（まだ作っていない） */
  route: string;
  /** 元の下絵（無ければ空：案を作った画面） */
  source: string;
}

// prettier-ignore
export const MOCKS: readonly MockEntry[] = [
  { id: "v2-today", screen: "today", label: "今日", ticket: "K-2001", route: "/today", source: "06_mockup/v1/v1-today.html" },
  { id: "v2-tasks", screen: "tasks", label: "タスク", ticket: "K-2001", route: "/tasks", source: "06_mockup/v1/v1-tasks.html" },
  { id: "v2-my-progress", screen: "my-progress", label: "自分の目標", ticket: "K-2001", route: "/my-progress", source: "06_mockup/v1/v1-my-progress.html" },
  { id: "v2-review", screen: "review", label: "ふりかえり", ticket: "K-2002", route: "/review", source: "06_mockup/v1/v1-review.html" },
  { id: "v2-hypotheses", screen: "hypotheses", label: "仮説と施策", ticket: "K-2002", route: "/hypotheses", source: "06_mockup/v1/v1-hypotheses.html" },
  { id: "v2-goals", screen: "goals", label: "目標", ticket: "K-2002", route: "/goals", source: "06_mockup/v1/v1-goals.html" },
  { id: "v2-goal-allocation", screen: "goal-allocation", label: "目標の配分", ticket: "K-2003", route: "/goals/:id/allocation", source: "06_mockup/v1/v1-goal-allocation.html" },
  { id: "v2-goal-edit", screen: "goal-edit", label: "目標を改訂する", ticket: "K-2003", route: "/goals/:id/edit", source: "06_mockup/v1/v1-goal-edit.html" },
  { id: "v2-company-model", screen: "company-model", label: "会社モデル", ticket: "K-2003", route: "/company-model", source: "06_mockup/v1/v1-company-model.html" },
  { id: "v2-records", screen: "records", label: "台帳", ticket: "K-2004", route: "/records", source: "06_mockup/v1/v1-records.html" },
  { id: "v2-record-detail", screen: "record-detail", label: "台帳の1件", ticket: "K-2004", route: "/records/:id", source: "06_mockup/v1/v1-record-detail.html" },
  { id: "v2-ledger-def", screen: "ledger-def", label: "台帳の形", ticket: "K-2004", route: "/settings/ledgers", source: "06_mockup/v1/v1-ledger-def.html" },
  { id: "v2-import", screen: "import", label: "取り込み", ticket: "K-2005", route: "/import", source: "06_mockup/v1/v1-import.html" },
  { id: "v2-export", screen: "export", label: "持ち出す", ticket: "K-2005", route: "/export", source: "06_mockup/v1/v1-export.html" },
  { id: "v2-account-close", screen: "account-close", label: "退会する", ticket: "K-2005", route: "/settings/close", source: "06_mockup/v1/v1-account-close.html" },
  { id: "v2-ai-staff", screen: "ai-staff", label: "AI社員", ticket: "K-2006", route: "/ai-staff", source: "06_mockup/v1/v1-ai-staff.html" },
  { id: "v2-ai-staff-detail", screen: "ai-staff-detail", label: "AI社員の1体", ticket: "K-2006", route: "/ai-staff/:id", source: "06_mockup/v1/v1-ai-staff-detail.html" },
  { id: "v2-clone-thread", screen: "clone-thread", label: "自分のAIとAI社員のやりとり", ticket: "K-2006", route: "/ai/thread", source: "06_mockup/v1/v1-clone-thread.html" },
  { id: "v2-automation-repair", screen: "automation-repair", label: "覚え直させる", ticket: "K-2007", route: "/automations/:id/repair", source: "06_mockup/v1/v1-automation-repair.html" },
  { id: "v2-duties", screen: "duties", label: "担当業務", ticket: "K-2007", route: "/duties", source: "06_mockup/v1/v1-duties.html" },
  { id: "v2-policies", screen: "policies", label: "ルール", ticket: "K-2007", route: "/policies", source: "06_mockup/v1/v1-policies.html" },
  { id: "v2-rules", screen: "rules", label: "ルール", ticket: "K-2008", route: "/ai/rules", source: "" },
  { id: "v2-work-types", screen: "work-types", label: "業務の型", ticket: "K-2008", route: "/ai/work-types", source: "" },
  { id: "v2-layers", screen: "layers", label: "グループ（メンバーの中）", ticket: "K-2008", route: "/workspace/members/groups", source: "" },
  { id: "v2-services", screen: "services", label: "外部サービスの連携", ticket: "K-2009", route: "/services", source: "06_mockup/v1/v1-services.html" },
  { id: "v2-llm-routes", screen: "llm-routes", label: "AI の経路", ticket: "K-2009", route: "/settings/llm", source: "06_mockup/v2/v2-llm-routes.html" },
  { id: "v2-app-setup", screen: "app-setup", label: "アプリと通知", ticket: "K-2009", route: "/settings/app", source: "06_mockup/v2/v2-app-setup.html" },
  { id: "v2-security-brief", screen: "security-brief", label: "この製品でできること・できないこと", ticket: "K-2010", route: "/security", source: "06_mockup/v1/v1-security-brief.html" },
  { id: "v2-disclosure", screen: "disclosure", label: "開示資料", ticket: "K-2010", route: "/security/disclosure", source: "06_mockup/v2/v2-disclosure.html" },
  { id: "v2-billing-setup", screen: "billing-setup", label: "支払い方法を登録する", ticket: "K-2010", route: "/billing-setup", source: "06_mockup/v2/v2-billing-setup.html" },
  { id: "v2-ops-audit", screen: "ops-audit", label: "運営：運営の証跡", ticket: "K-2011", route: "/ops/audit", source: "06_mockup/v1/v1-ops-audit.html" },
  { id: "v2-ops-catalog", screen: "ops-catalog", label: "運営：配るもの", ticket: "K-2011", route: "/ops/catalog", source: "06_mockup/v1/v1-ops-catalog.html" },
  { id: "v2-ops-review", screen: "ops-review", label: "運営：公開の審査", ticket: "K-2011", route: "/ops/review", source: "06_mockup/v1/v1-ops-review.html" },
  { id: "v2-ops-services", screen: "ops-services", label: "運営：サービス台帳", ticket: "K-2012", route: "/ops/services", source: "06_mockup/v1/v1-ops-services.html" },
  { id: "v2-ops-disclosure", screen: "ops-disclosure", label: "運営：開示資料", ticket: "K-2012", route: "/ops/disclosure", source: "06_mockup/v2/v2-ops-disclosure.html" },
  { id: "v2-ops-llm", screen: "ops-llm", label: "運営：AI の経路と使用量", ticket: "K-2012", route: "/ops/llm", source: "06_mockup/v2/v2-ops-llm.html" },
];
