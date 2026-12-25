import type { V2Screen } from "@/features/V2/types";
import { OPS_AUDIT, OPS_AUDIT_EMPTY } from "./sample";
import { OpsAuditView } from "./views";

export const SCREEN: V2Screen = {
  id: "ops-audit",
  frame: "ops",
  crumbs: [{ label: "運営の記録" }],
  states: [
    {
      key: "default",
      label: "運営の記録：6 行（誰が・どのワークスペースに・何をしたか・理由）",
      render: () => <OpsAuditView {...OPS_AUDIT} />,
    },
    {
      key: "security",
      label: "セキュリティの出来事：3 行（本人の確かめを待っているものが 1）",
      render: () => <OpsAuditView {...OPS_AUDIT} tab="security" />,
    },
    {
      key: "people",
      label: "運営の人：3 人とできること（変えるのは「運営の人」の画面）",
      render: () => <OpsAuditView {...OPS_AUDIT} tab="people" />,
    },
    {
      key: "empty",
      label: "記録が 0 件（運営を始めたばかり・書き出すは押せない）",
      render: () => <OpsAuditView {...OPS_AUDIT_EMPTY} />,
    },
    {
      key: "empty-security",
      label: "セキュリティの出来事が 0 件",
      render: () => <OpsAuditView {...OPS_AUDIT_EMPTY} tab="security" />,
    },
  ],
};
