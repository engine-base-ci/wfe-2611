import type { V2Screen } from "@/features/V2/types";
import { AI_STAFF_DELETE, AI_STAFF_DETAIL } from "./sample";
import { AiStaffDeleteView, AiStaffDetailView } from "./views";

export const SCREEN: V2Screen = {
  id: "ai-staff-detail",
  frame: "work",
  crumbs: [{ label: "AI社員", href: "/ai-staff" }, { label: "経理社員" }],
  states: [
    {
      key: "default",
      label: "中身：担当業務・個人ルール・守るルール・記録",
      render: () => <AiStaffDetailView {...AI_STAFF_DETAIL} />,
    },
    { key: "means", label: "使える手段", render: () => <AiStaffDetailView {...AI_STAFF_DETAIL} tab="means" /> },
    {
      key: "types",
      label: "使える業務の型（権限者は外せる）",
      render: () => <AiStaffDetailView {...AI_STAFF_DETAIL} tab="types" />,
    },
    {
      key: "types-readonly",
      label: "使える業務の型（権限のない人：外せない）",
      render: () => <AiStaffDetailView {...AI_STAFF_DETAIL} tab="types" canDetach={false} />,
    },
    {
      key: "delete",
      label: "消す：引き継ぎ先を決めるまで消せない",
      render: () => <AiStaffDeleteView {...AI_STAFF_DELETE} />,
    },
    {
      key: "stopped",
      label: "AI が止まっている",
      render: () => <AiStaffDetailView {...AI_STAFF_DETAIL} stopped={{ repairHref: "/automations/invoice/repair" }} />,
    },
  ],
};
