// 36 個の画面の下絵の入口（K-2000）。画面ごとの中身は features/V2/<画面>/mock.tsx の SCREEN（葉 K-2001〜K-2012 が持つ）。
import type { V2Screen } from "@/features/V2/types";
import { SCREEN as S_ACCOUNT_CLOSE } from "@/features/V2/account-close/mock";
import { SCREEN as S_AI_STAFF } from "@/features/V2/ai-staff/mock";
import { SCREEN as S_AI_STAFF_DETAIL } from "@/features/V2/ai-staff-detail/mock";
import { SCREEN as S_APP_SETUP } from "@/features/V2/app-setup/mock";
import { SCREEN as S_AUTOMATION_REPAIR } from "@/features/V2/automation-repair/mock";
import { SCREEN as S_BILLING_SETUP } from "@/features/V2/billing-setup/mock";
import { SCREEN as S_CLONE_THREAD } from "@/features/V2/clone-thread/mock";
import { SCREEN as S_COMPANY_MODEL } from "@/features/V2/company-model/mock";
import { SCREEN as S_DISCLOSURE } from "@/features/V2/disclosure/mock";
import { SCREEN as S_DUTIES } from "@/features/V2/duties/mock";
import { SCREEN as S_EXPORT } from "@/features/V2/export/mock";
import { SCREEN as S_GOAL_ALLOCATION } from "@/features/V2/goal-allocation/mock";
import { SCREEN as S_GOAL_EDIT } from "@/features/V2/goal-edit/mock";
import { SCREEN as S_GOALS } from "@/features/V2/goals/mock";
import { SCREEN as S_HYPOTHESES } from "@/features/V2/hypotheses/mock";
import { SCREEN as S_IMPORT } from "@/features/V2/import/mock";
import { SCREEN as S_LAYERS } from "@/features/V2/layers/mock";
import { SCREEN as S_LEDGER_DEF } from "@/features/V2/ledger-def/mock";
import { SCREEN as S_LLM_ROUTES } from "@/features/V2/llm-routes/mock";
import { SCREEN as S_MY_PROGRESS } from "@/features/V2/my-progress/mock";
import { SCREEN as S_OPS_AUDIT } from "@/features/V2/ops-audit/mock";
import { SCREEN as S_OPS_CATALOG } from "@/features/V2/ops-catalog/mock";
import { SCREEN as S_OPS_DISCLOSURE } from "@/features/V2/ops-disclosure/mock";
import { SCREEN as S_OPS_LLM } from "@/features/V2/ops-llm/mock";
import { SCREEN as S_OPS_REVIEW } from "@/features/V2/ops-review/mock";
import { SCREEN as S_OPS_SERVICES } from "@/features/V2/ops-services/mock";
import { SCREEN as S_POLICIES } from "@/features/V2/policies/mock";
import { SCREEN as S_RECORD_DETAIL } from "@/features/V2/record-detail/mock";
import { SCREEN as S_RECORDS } from "@/features/V2/records/mock";
import { SCREEN as S_REVIEW } from "@/features/V2/review/mock";
import { SCREEN as S_RULES } from "@/features/V2/rules/mock";
import { SCREEN as S_SECURITY_BRIEF } from "@/features/V2/security-brief/mock";
import { SCREEN as S_SERVICES } from "@/features/V2/services/mock";
import { SCREEN as S_TASKS } from "@/features/V2/tasks/mock";
import { SCREEN as S_TODAY } from "@/features/V2/today/mock";
import { SCREEN as S_WORK_TYPES } from "@/features/V2/work-types/mock";

export const SCREENS: Readonly<Record<string, V2Screen>> = {
  today: S_TODAY,
  tasks: S_TASKS,
  "my-progress": S_MY_PROGRESS,
  review: S_REVIEW,
  hypotheses: S_HYPOTHESES,
  goals: S_GOALS,
  "goal-allocation": S_GOAL_ALLOCATION,
  "goal-edit": S_GOAL_EDIT,
  "company-model": S_COMPANY_MODEL,
  records: S_RECORDS,
  "record-detail": S_RECORD_DETAIL,
  "ledger-def": S_LEDGER_DEF,
  import: S_IMPORT,
  export: S_EXPORT,
  "account-close": S_ACCOUNT_CLOSE,
  "ai-staff": S_AI_STAFF,
  "ai-staff-detail": S_AI_STAFF_DETAIL,
  "clone-thread": S_CLONE_THREAD,
  "automation-repair": S_AUTOMATION_REPAIR,
  duties: S_DUTIES,
  policies: S_POLICIES,
  rules: S_RULES,
  "work-types": S_WORK_TYPES,
  layers: S_LAYERS,
  services: S_SERVICES,
  "llm-routes": S_LLM_ROUTES,
  "app-setup": S_APP_SETUP,
  "security-brief": S_SECURITY_BRIEF,
  disclosure: S_DISCLOSURE,
  "billing-setup": S_BILLING_SETUP,
  "ops-audit": S_OPS_AUDIT,
  "ops-catalog": S_OPS_CATALOG,
  "ops-review": S_OPS_REVIEW,
  "ops-services": S_OPS_SERVICES,
  "ops-disclosure": S_OPS_DISCLOSURE,
  "ops-llm": S_OPS_LLM,
};
