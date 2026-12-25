import type { V2Screen } from "@/features/V2/types";
import { OPS_SERVICES, OPS_SERVICES_EMPTY } from "./sample";
import { OpsServicesView } from "./views";

export const SCREEN: V2Screen = {
  id: "ops-services",
  frame: "ops",
  crumbs: [{ label: "サービス台帳" }],
  states: [
    {
      key: "default",
      label: "台帳に 7 行・版 2 つ・会社からの申請に未判定 1",
      render: () => <OpsServicesView {...OPS_SERVICES} />,
    },
    {
      key: "no-request",
      label: "会社からの申請が 0 件",
      render: () => <OpsServicesView {...OPS_SERVICES} requests={[]} />,
    },
    {
      key: "empty",
      label: "まだサービスが 1 つも無い（版も申請も無い）",
      render: () => <OpsServicesView {...OPS_SERVICES_EMPTY} />,
    },
  ],
};
